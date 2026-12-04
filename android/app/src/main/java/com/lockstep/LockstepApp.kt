package com.lockstep

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager

class LockstepApp : Application() {
    override fun onCreate() {
        super.onCreate()
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CH_STATUS, "Status", NotificationManager.IMPORTANCE_LOW))
        nm.createNotificationChannel(NotificationChannel(CH_ALERT, "Payment alerts", NotificationManager.IMPORTANCE_HIGH))
    }

    companion object {
        const val CH_STATUS = "status"
        const val CH_ALERT = "alert"
    }
}
