package au.com.zeroultra.bitscrush

import android.app.Activity
import com.google.android.gms.games.PlayGames
import com.google.android.gms.games.PlayGamesSdk
import com.google.android.gms.games.snapshot.SnapshotMetadataChange

/**
 * Google Play Games Services v2 integration:
 * - Silent sign-in & Gamer Tag retrieval
 * - High-score Leaderboard submission & native overlay
 * - 8 Achievements / Badges triggered directly from C99 g_machine.pgs_queue
 * - Cloud Save (SnapshotsClient) persisting the 44-byte bc_save_t binary struct (coins, crates, passives)
 */
class PlayGamesManager(
    private val activity: Activity,
    private val onGamerTagReady: (String) -> Unit,
    private val onCloudSaveLoaded: (ByteArray) -> Unit,
) {
    companion object {
        private const val SNAPSHOT_NAME = "bits_crush_save_v1"
        private const val RC_LEADERBOARD = 9001
        private const val RC_ACHIEVEMENTS = 9002

        // Mirrors core/bits_crush.h BC_PGS_* & BC_ACH_*
        const val PGS_SUBMIT_SCORE = 1
        const val PGS_UNLOCK_ACH = 2
        const val PGS_INCREMENT_ACH = 3
        const val PGS_CLOUD_SAVE = 4
    }

    private var signedIn = false

    fun initializeAndSignIn() {
        PlayGamesSdk.initialize(activity)
        val signInClient = PlayGames.getGamesSignInClient(activity)
        signInClient.isAuthenticated.addOnCompleteListener { task ->
            val ok = task.isSuccessful && task.result.isAuthenticated
            signedIn = ok
            if (ok) {
                fetchGamerTag()
                loadCloudSave()
            }
        }
    }

    private fun fetchGamerTag() {
        PlayGames.getPlayersClient(activity).currentPlayer.addOnSuccessListener { player ->
            onGamerTagReady(player.displayName)
        }
    }

    fun dispatchEvents(events: IntArray, count: Int, saveBytesProvider: () -> ByteArray) {
        if (!signedIn || count <= 0) return
        var needsCloudSave = false
        for (i in 0 until count) {
            val type = events[i * 3]
            val id = events[i * 3 + 1]
            val value = events[i * 3 + 2]
            when (type) {
                PGS_SUBMIT_SCORE -> {
                    val lbId = activity.getString(R.string.leaderboard_high_score)
                    PlayGames.getLeaderboardsClient(activity).submitScore(lbId, value.toLong())
                }
                PGS_UNLOCK_ACH -> {
                    achievementResId(id)?.let { resId ->
                        PlayGames.getAchievementsClient(activity).unlock(activity.getString(resId))
                    }
                }
                PGS_INCREMENT_ACH -> {
                    achievementResId(id)?.let { resId ->
                        PlayGames.getAchievementsClient(activity)
                            .increment(activity.getString(resId), value.coerceAtLeast(1))
                    }
                }
                PGS_CLOUD_SAVE -> needsCloudSave = true
            }
        }
        if (needsCloudSave) saveToCloud(saveBytesProvider())
    }

    private fun achievementResId(achId: Int): Int? = when (achId) {
        1 -> R.string.achievement_first_crush
        2 -> R.string.achievement_chain_10
        3 -> R.string.achievement_chain_25
        4 -> R.string.achievement_first_boss
        5 -> R.string.achievement_boss_5
        6 -> R.string.achievement_sugar_fever
        7 -> R.string.achievement_byte_master
        8 -> R.string.achievement_mythic_jackpot
        else -> null
    }

    fun showLeaderboard() {
        if (!signedIn) return
        val lbId = activity.getString(R.string.leaderboard_high_score)
        PlayGames.getLeaderboardsClient(activity)
            .getLeaderboardIntent(lbId)
            .addOnSuccessListener { intent -> activity.startActivityForResult(intent, RC_LEADERBOARD) }
    }

    fun showAchievements() {
        if (!signedIn) return
        PlayGames.getAchievementsClient(activity)
            .achievementsIntent
            .addOnSuccessListener { intent -> activity.startActivityForResult(intent, RC_ACHIEVEMENTS) }
    }

    private fun loadCloudSave() {
        PlayGames.getSnapshotsClient(activity)
            .open(SNAPSHOT_NAME, true)
            .addOnSuccessListener { dataOrConflict ->
                val snapshot = dataOrConflict.data ?: return@addOnSuccessListener
                val bytes = snapshot.snapshotContents.readFully()
                if (bytes.size >= 44) onCloudSaveLoaded(bytes)
            }
    }

    fun saveToCloud(bytes: ByteArray) {
        if (!signedIn || bytes.size < 44) return
        PlayGames.getSnapshotsClient(activity)
            .open(SNAPSHOT_NAME, true)
            .addOnSuccessListener { dataOrConflict ->
                val snapshot = dataOrConflict.data ?: return@addOnSuccessListener
                snapshot.snapshotContents.writeBytes(bytes)
                val meta = SnapshotMetadataChange.Builder()
                    .setDescription("Bits Crush Loot, Coins & Permanent Unlocks")
                    .build()
                PlayGames.getSnapshotsClient(activity).commitAndClose(snapshot, meta)
            }
    }
}
