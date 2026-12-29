package local.phonebench;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/** An Android project on disk: its Gradle folder and the modules that build an app. */
record AndroidApp(Path dir, List<String> modules) {
    private static final Pattern PLUGIN = Pattern.compile("com\\.android\\.application\\b|plugins\\.[\\w.]*android[\\w.]*application\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern INCLUDE = Pattern.compile("\\binclude\\b\\s*\\(?[^)\\n]*(?:,\\s*\\n[^)\\n]*)*");
    private static final Pattern NAME = Pattern.compile("[\"']:?([\\w:.-]+)[\"']");

    /** Looks in the open folder, then up to two folders down in case its parent was opened. */
    static AndroidApp find(Path root) {
        if (root == null) return null;
        AndroidApp here = read(root);
        if (here != null) return here;
        for (Path a : children(root)) {
            AndroidApp app = read(a);
            if (app != null) return app;
        }
        for (Path a : children(root)) for (Path b : children(a)) {
            AndroidApp app = read(b);
            if (app != null) return app;
        }
        return null;
    }

    static AndroidApp read(Path dir) {
        String settings = strip(either(dir, "settings.gradle"));
        if (settings.isEmpty()) return null;
        List<String> found = new ArrayList<>();
        Matcher call = INCLUDE.matcher(settings);
        while (call.find()) {
            Matcher m = NAME.matcher(call.group());
            while (m.find()) if (!found.contains(m.group(1)) && isApp(dir.resolve(m.group(1).replace(':', '/')))) found.add(m.group(1));
        }
        if (isApp(dir)) found.add(0, "");
        return found.isEmpty() ? null : new AndroidApp(dir, List.copyOf(found));
    }

    private static boolean isApp(Path dir) {
        String build = strip(either(dir, "build.gradle"));
        return (build.contains("applicationId") && build.matches("(?s).*\\bandroid\\s*\\{.*")) || build.lines().anyMatch(l -> PLUGIN.matcher(l).find() && !l.matches(".*apply\\s*(\\(\\s*)?false.*"));
    }
    private static String either(Path dir, String name) {
        for (String n : new String[]{name + ".kts", name}) {
            try { return Files.readString(dir.resolve(n)); } catch (IOException | RuntimeException ignored) { /* try the other one */ }
        }
        return "";
    }
    private static String strip(String s) { return s.replaceAll("(?s)/\\*.*?\\*/", "").replaceAll("(?m)^\\s*//.*$", "").replace("\r", ""); }

    private static List<Path> children(Path dir) {
        try (Stream<Path> s = Files.list(dir)) {
            return s.filter(p -> { String n = p.getFileName().toString(); return !n.startsWith(".") && !n.equals("node_modules") && !n.equals("build") && Files.isDirectory(p); }).sorted().limit(60).toList();
        } catch (IOException | RuntimeException e) { return List.of(); }
    }
}
