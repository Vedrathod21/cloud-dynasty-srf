package com.clouddynasty.srf.data

import androidx.room.*

/**
 * SRF-001 Milestone 3 — Android Room (SQLite WAL) Durable BPv7 Bundle Queue
 * Guarantees queued AI render jobs & return bundles survive phone power-off and reboots.
 */
@Entity(
    tableName = "dtn_bundles",
    indices = [Index(value = ["status", "priority", "createdAt"])]
)
data class DtnBundleEntity(
    @PrimaryKey val bundleId: String,
    val jobId: String,
    val sourceNode: String,
    val destinationNode: String,
    val status: String, // PENDING | IN_TRANSIT | HELD_NO_CONTACT | CORRUPTED | DELIVERED | FAILED
    val priority: String,
    val hopCount: Int,
    val totalChunks: Int,
    val verifiedChunks: Int,
    val ed25519Signature: String,
    val e2eeAlgorithm: String,
    val payloadFilePath: String,
    val createdAt: Long,
    val expiresAt: Long
)

@Dao
interface DtnBundleDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(bundle: DtnBundleEntity)

    @Query("SELECT * FROM dtn_bundles WHERE status IN ('PENDING', 'IN_TRANSIT', 'HELD_NO_CONTACT') ORDER BY createdAt ASC")
    suspend fun listPending(): List<DtnBundleEntity>

    @Query("SELECT * FROM dtn_bundles WHERE bundleId = :bundleId LIMIT 1")
    suspend fun findById(bundleId: String): DtnBundleEntity?

    @Query("UPDATE dtn_bundles SET status = :status, verifiedChunks = :verifiedChunks WHERE bundleId = :bundleId")
    suspend fun updateProgress(bundleId: String, status: String, verifiedChunks: Int)

    @Query("DELETE FROM dtn_bundles WHERE expiresAt < :nowEpochSec AND status = 'DELIVERED'")
    suspend fun pruneExpired(nowEpochSec: Long): Int
}

@Database(entities = [DtnBundleEntity::class], version = 1, exportSchema = true)
abstract class SrfDtnDatabase : RoomDatabase() {
    abstract fun bundles(): DtnBundleDao
}
