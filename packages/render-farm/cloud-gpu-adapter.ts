/**
 * SRF-001 Hybrid Cloud GPU Provider Adapter (Milestone 7)
 * Pluggable interface for burst-provisioning spot GPU instances (RunPod, Lambda, Vast.ai)
 * with strict per-job USD budget caps and automatic idle teardown.
 */

export interface CloudGpuSpec {
  provider: 'runpod' | 'lambda' | 'vast';
  region: string;
  gpuModel: string;
  minVramGb: number;
  maxHourlyUsd: number;
  containerImage: string;
  controlPlaneUrl: string;
}

export interface ProvisionedInstance {
  instanceId: string;
  provider: CloudGpuSpec['provider'];
  gpuModel: string;
  vramGb: number;
  hourlyCostUsd: number;
  status: 'starting' | 'running' | 'terminated';
  createdAt: string;
}

export interface CloudGpuProviderAdapter {
  readonly name: string;
  provision(spec: CloudGpuSpec, maxJobBudgetUsd: number, estJobHours: number): Promise<ProvisionedInstance>;
  terminate(instanceId: string): Promise<{ terminated: boolean; instanceId: string }>;
}

/**
 * Reference RunPod GraphQL / REST Adapter (API key injected strictly via server-side env var).
 */
export class RunPodSpotAdapter implements CloudGpuProviderAdapter {
  readonly name = 'runpod-spot';
  private readonly apiKey: string;

  constructor(apiKey: string = process.env.RUNPOD_API_KEY || '') {
    this.apiKey = apiKey;
  }

  async provision(
    spec: CloudGpuSpec,
    maxJobBudgetUsd: number,
    estJobHours: number
  ): Promise<ProvisionedInstance> {
    const projectedCost = Number((spec.maxHourlyUsd * estJobHours).toFixed(4));
    if (projectedCost > maxJobBudgetUsd) {
      throw new Error(
        `Cost-cap guardrail rejected provisioning: projected $${projectedCost.toFixed(3)} exceeds cap $${maxJobBudgetUsd.toFixed(2)}`
      );
    }
    if (!this.apiKey) {
      throw new Error('RUNPOD_API_KEY is not configured in server environment');
    }

    const res = await fetch('https://api.runpod.io/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        query: `mutation {
          podFindAndDeployOnDemand(input: {
            cloudType: COMMUNITY,
            gpuCount: 1,
            minVcpuCount: 8,
            minMemoryInGb: 32,
            gpuTypeId: "${spec.gpuModel}",
            name: "srf-001-burst-worker",
            imageName: "${spec.containerImage}",
            env: [{ key: "SRF_CONTROL_PLANE_URL", value: "${spec.controlPlaneUrl}" }]
          }) { id desiredStatus costPerHr }
        }`,
      }),
    });

    if (!res.ok) {
      throw new Error(`RunPod API error: HTTP ${res.status}`);
    }
    const payload = (await res.json()) as {
      data?: { podFindAndDeployOnDemand?: { id: string; costPerHr: number } };
    };
    const pod = payload.data?.podFindAndDeployOnDemand;
    if (!pod?.id) {
      throw new Error('RunPod did not return a provisioned pod ID');
    }

    return {
      instanceId: pod.id,
      provider: 'runpod',
      gpuModel: spec.gpuModel,
      vramGb: spec.minVramGb,
      hourlyCostUsd: pod.costPerHr ?? spec.maxHourlyUsd,
      status: 'starting',
      createdAt: new Date().toISOString(),
    };
  }

  async terminate(instanceId: string): Promise<{ terminated: boolean; instanceId: string }> {
    if (!this.apiKey) {
      throw new Error('RUNPOD_API_KEY is not configured in server environment');
    }
    const res = await fetch('https://api.runpod.io/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        query: `mutation { podTerminate(input: { podId: "${instanceId}" }) }`,
      }),
    });
    return { terminated: res.ok, instanceId };
  }
}
