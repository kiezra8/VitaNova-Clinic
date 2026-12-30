package com.kiecare;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Sends "Decline" straight to WonaHealth's call service, without opening the app. */
final class CallSignals {
    // Public app keys (the same ones the website uses)
    private static final String SUPABASE_URL = "https://skthogttabcvfvhqujra.supabase.co";
    private static final String SITE = "https://wonahealth.com";

    private CallSignals() {}

    static void sendDecline(String clinicianId, String sessionId, String callType) {
        if (clinicianId == null || sessionId == null) return;
        new Thread(() -> {
            try {
                JSONObject payload = new JSONObject();
                payload.put("sessionId", sessionId);
                payload.put("fromRole", "doctor");
                JSONObject row = new JSONObject();
                row.put("signal_type", "DECLINE");
                row.put("from_role", "doctor");
                row.put("caller_name", "Doctor");
                row.put("target_clinician_id", clinicianId);
                row.put("call_type", callType == null ? "video" : callType);
                row.put("session_id", sessionId);
                row.put("payload", payload);

                String res = post(SUPABASE_URL + "/rest/v1/call_signals", row.toString(), true);
                String id = new JSONArray(res).getJSONObject(0).optString("id", "");
                if (!id.isEmpty()) {
                    // Stop this doctor's other phones ringing too
                    post(SITE + "/api/push-call", new JSONObject().put("id", id).toString(), false);
                }
            } catch (Exception ignored) {
                // no internet: the patient's call stops by itself after a minute
            }
        }).start();
    }

    private static String post(String url, String body, boolean supabase) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10_000);
        c.setReadTimeout(10_000);
        c.setRequestMethod("POST");
        c.setDoOutput(true);
        c.setRequestProperty("Content-Type", "application/json");
        if (supabase) {
            String key = BuildConfig.SUPABASE_ANON_KEY;
            c.setRequestProperty("apikey", key);
            c.setRequestProperty("Authorization", "Bearer " + key);
            c.setRequestProperty("Prefer", "return=representation");
        }
        try (OutputStream o = c.getOutputStream()) {
            o.write(body.getBytes(StandardCharsets.UTF_8));
        }
        int code = c.getResponseCode();
        InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        if (in != null) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            in.close();
        }
        c.disconnect();
        if (code >= 400) throw new Exception("HTTP " + code);
        return out.toString("UTF-8");
    }
}
