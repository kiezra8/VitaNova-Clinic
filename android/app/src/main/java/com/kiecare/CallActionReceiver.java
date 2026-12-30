package com.kiecare;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** "Decline" on the call notification or the call screen. */
public class CallActionReceiver extends BroadcastReceiver {
    static final String ACTION_DECLINE = "com.kiecare.DECLINE_CALL";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (!ACTION_DECLINE.equals(intent.getAction())) return;
        decline(ctx, intent);
    }

    static void decline(Context ctx, Intent intent) {
        String session = intent.getStringExtra(CallNotifications.EXTRA_SESSION);
        String clinician = intent.getStringExtra(CallNotifications.EXTRA_CLINICIAN);
        String type = intent.getStringExtra(CallNotifications.EXTRA_TYPE);
        CallNotifications.stopRinging(ctx, session, false, null);
        // Tell the patient (and this doctor's other phones) in the background
        CallSignals.sendDecline(clinician, session, type);
    }
}
