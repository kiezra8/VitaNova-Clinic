package com.kiecare;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    /** True while the app is on screen: then the app itself rings, not the notification */
    static volatile boolean visible = false;

    @Override
    public void onResume() {
        super.onResume();
        visible = true;
    }

    @Override
    public void onPause() {
        visible = false;
        super.onPause();
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CallPushPlugin.class);
        super.onCreate(savedInstanceState);
        handleAnswer(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleAnswer(intent);
    }

    /** The doctor tapped Answer on the call notification or the call screen */
    private void handleAnswer(Intent intent) {
        if (intent == null || !intent.getBooleanExtra(CallNotifications.EXTRA_ANSWER, false)) return;
        intent.removeExtra(CallNotifications.EXTRA_ANSWER);
        CallNotifications.stopRinging(this, intent.getStringExtra(CallNotifications.EXTRA_SESSION), false, null);
        IncomingCallActivity.showOverLockScreen(this); // the call opens even if the phone is locked
        CallPushPlugin.deliverAnswer(intent);
    }
}
