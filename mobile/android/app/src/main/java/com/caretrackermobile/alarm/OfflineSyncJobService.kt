package com.caretrackermobile.alarm

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import com.facebook.react.HeadlessJsTaskService

class OfflineSyncJobService : JobService() {
    companion object {
        private const val JOB_ID = 4401
        @Volatile private var activeInstance: OfflineSyncJobService? = null
        @Volatile private var activeParams: JobParameters? = null

        fun schedule(context: Context) {
            try {
                val js = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler ?: return
                val info = JobInfo.Builder(
                    JOB_ID,
                    ComponentName(context, OfflineSyncJobService::class.java)
                )
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true)
                    .build()
                js.schedule(info)
            } catch (_: Exception) {
            }
        }

        fun notifyFinished() {
            val inst = activeInstance ?: return
            val params = activeParams ?: return
            activeInstance = null
            activeParams = null
            inst.jobFinished(params, false)
        }
    }

    private val handler = Handler(Looper.getMainLooper())
    private val timeoutRunnable = Runnable { notifyFinished() }

    override fun onStartJob(params: JobParameters?): Boolean {
        activeInstance = this
        activeParams = params
        handler.postDelayed(timeoutRunnable, 25_000L)
        return try {
            val serviceIntent = Intent(applicationContext, OfflineSyncHeadlessService::class.java)
            applicationContext.startService(serviceIntent)
            HeadlessJsTaskService.acquireWakeLockNow(applicationContext)
            true
        } catch (_: Exception) {
            handler.removeCallbacks(timeoutRunnable)
            activeInstance = null
            activeParams = null
            false
        }
    }

    override fun onStopJob(params: JobParameters?): Boolean {
        handler.removeCallbacks(timeoutRunnable)
        activeInstance = null
        activeParams = null
        return true
    }
}
