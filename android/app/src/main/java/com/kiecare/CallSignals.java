package com.kiecare;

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
                JSONObject args = new JSONObject();
                args.put("p_session_id", sessionId);
                args.put("p_clinician_id", clinicianId);
                args.put("p_call_type", callType == null ? "video" : callType);
                // Returns the new DECLINE row id (a JSON string), or null if the call is no longer ringing
                String res = post(SUPABASE_URL + "/rest/v1/rpc/wh_decline_call", args.toString(), true).trim();
                String id = res.startsWith("\"") ? res.substring(1, res.length() - 1) : "";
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
