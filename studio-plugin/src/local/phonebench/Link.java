package local.phonebench;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/** Talks to the Phonebench app on this PC. Every call here blocks, so keep it off the UI thread. */
final class Link {
    record Phone(String id, String name, String android, String state, String serial) {
        boolean on() { return "ready".equals(state); }
        boolean off() { return "off".equals(state); }
        @Override public String toString() { return name; }
    }
    record Status(List<Phone> phones, String selected, List<Path> projects) { }

    private Link() { }

    private static Path home() { return Path.of(System.getProperty("user.home"), ".phonebench"); }

    /** True once Phonebench has been opened on this PC at least once. */
    static boolean installed() { return Files.exists(home().resolve("app.json")); }

    private static JsonObject read(String name) throws IOException {
        return JsonParser.parseString(Files.readString(home().resolve(name))).getAsJsonObject();
    }

    private static byte[] call(String method, String route, JsonObject body) throws IOException {
        JsonObject s = read("session.json");
        HttpURLConnection c = (HttpURLConnection) URI.create("http://127.0.0.1:" + s.get("port").getAsInt() + route).toURL().openConnection(Proxy.NO_PROXY);
        c.setRequestMethod(method);
        c.setRequestProperty("X-Phonebench-Token", s.get("token").getAsString());
        c.setRequestProperty("X-Phonebench-Client", "studio");
        c.setConnectTimeout(1500);
        c.setReadTimeout(15000);
        try {
            if (body != null) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                try (var out = c.getOutputStream()) { out.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            }
            int code = c.getResponseCode();
            try (var in = code < 400 ? c.getInputStream() : c.getErrorStream()) {
                byte[] data = in == null ? new byte[0] : in.readAllBytes();
                if (code >= 400) throw new IOException(code == 404 ? "Phonebench is out of date. Update it and open it again." : new String(data, StandardCharsets.UTF_8));
                return data;
            }
        } finally { c.disconnect(); }
    }

    static Status status() throws IOException {
        JsonObject o = JsonParser.parseString(new String(call("GET", "/status", null), StandardCharsets.UTF_8)).getAsJsonObject();
        List<Phone> phones = new ArrayList<>();
        for (JsonElement e : o.getAsJsonArray("phones")) {
            JsonObject p = e.getAsJsonObject();
            phones.add(new Phone(text(p, "id"), text(p, "name"), text(p, "android"), text(p, "state"), text(p, "serial")));
        }
        List<Path> projects = new ArrayList<>();
        JsonArray dirs = o.getAsJsonArray("projects");
        for (JsonElement e : dirs) projects.add(Path.of(e.getAsString()));
        return new Status(phones, text(o, "selected"), projects);
    }
    private static String text(JsonObject o, String key) { return o.has(key) && !o.get(key).isJsonNull() ? o.get(key).getAsString() : ""; }

    /** start, stop, select or show. */
    static void tell(String action, String phone) throws IOException {
        JsonObject o = new JsonObject();
        o.addProperty("id", phone);
        call("POST", "/" + action, o);
    }

    /** A PNG of what a running phone is showing, or null. */
    static byte[] screen(String phone) throws IOException {
        byte[] b = call("GET", "/screen?id=" + java.net.URLEncoder.encode(phone, StandardCharsets.UTF_8), null);
        return b.length == 0 ? null : b;
    }

    static void open() throws IOException {
        List<String> command = new ArrayList<>();
        for (JsonElement e : read("app.json").getAsJsonArray("command")) command.add(e.getAsString());
        new ProcessBuilder(command).redirectOutput(ProcessBuilder.Redirect.DISCARD).redirectError(ProcessBuilder.Redirect.DISCARD).start();
    }
}
