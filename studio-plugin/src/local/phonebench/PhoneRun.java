package local.phonebench;

import com.intellij.execution.Executor;
import com.intellij.execution.configurations.ConfigurationFactory;
import com.intellij.execution.configurations.RunProfileState;
import com.intellij.execution.configurations.RuntimeConfigurationError;
import com.intellij.execution.configurations.RuntimeConfigurationException;
import com.intellij.execution.executors.DefaultRunExecutor;
import com.intellij.execution.runners.ExecutionEnvironment;
import com.intellij.notification.NotificationGroupManager;
import com.intellij.notification.NotificationType;
import com.intellij.openapi.externalSystem.model.execution.ExternalSystemTaskExecutionSettings;
import com.intellij.openapi.externalSystem.service.execution.ExternalSystemRunConfiguration;
import com.intellij.openapi.options.SettingsEditor;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.util.InvalidDataException;
import com.intellij.openapi.util.WriteExternalException;
import org.jdom.Element;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;
import org.jetbrains.plugins.gradle.service.execution.GradleRunConfiguration;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

/** A Gradle run that builds the app in Android Studio, then hands it to Phonebench. */
public final class PhoneRun extends GradleRunConfiguration {
    /** Blank means: the app folder found in the open project. */
    String folder = "";
    String module = "";
    String variant = "debug";
    /** Blank means: whichever phone is selected in Phonebench. */
    String phone = "";

    PhoneRun(Project project, ConfigurationFactory factory, String name) {
        super(project, factory, name);
        setDebugServerProcess(false);
        setReattachDebugProcess(false);
    }

    AndroidApp app() {
        if (!folder.isBlank()) return AndroidApp.read(Path.of(folder));
        String base = getProject().getBasePath();
        return base == null ? null : AndroidApp.find(Path.of(base));
    }

    @Override public RunProfileState getState(@NotNull Executor executor, @NotNull ExecutionEnvironment env) {
        if (!DefaultRunExecutor.EXECUTOR_ID.equals(executor.getId())) {
            NotificationGroupManager.getInstance().getNotificationGroup("Phonebench")
                .createNotification("Use the app configuration to debug", "Phonebench runs the app without a debugger. For breakpoints, start the phone in the Phonebench panel, choose your normal app configuration, pick that phone and press Debug.", NotificationType.INFORMATION)
                .notify(getProject());
            return null;
        }
        prepare();
        return super.getState(executor, env);
    }

    /** Fill in the Gradle command from the settings above. */
    void prepare() {
        AndroidApp app = app();
        if (app == null) return; // checkConfiguration has already explained this
        String mod = app.modules().contains(module) ? module : app.modules().get(0);
        ExternalSystemTaskExecutionSettings s = getSettings();
        s.setExternalProjectPath(app.dir().toString().replace('\\', '/'));
        s.setTaskNames(List.of("phonebenchRun"));
        s.setScriptParameters("--init-script \"" + script().toString().replace('\\', '/') + "\" -Pphonebench.module=" + mod
            + " -Pphonebench.variant=" + variant + (phone.isBlank() ? "" : " -Pphonebench.device=" + phone));
    }

    private static Path script() {
        Path file = Path.of(System.getProperty("user.home"), ".phonebench", "studio.gradle");
        try (InputStream in = PhoneRun.class.getResourceAsStream("/phonebench.gradle")) {
            byte[] want = in.readAllBytes();
            Files.createDirectories(file.getParent());
            if (!Files.exists(file) || !java.util.Arrays.equals(Files.readAllBytes(file), want)) Files.write(file, want);
        } catch (IOException e) { throw new java.io.UncheckedIOException(e); }
        return file;
    }

    @Override public void checkConfiguration() throws RuntimeConfigurationException {
        if (app() == null) {
            throw new RuntimeConfigurationError(folder.isBlank()
                ? "\"" + getProject().getName() + "\" has no Android app in it. Open your Android project, or choose its folder here."
                : "No Android app found in that folder. Choose the one with settings.gradle in it.");
        }
        if (!variant.matches("[A-Za-z][A-Za-z0-9]*")) throw new RuntimeConfigurationError("The build variant should look like debug or freeDebug.");
        if (!phone.matches("[A-Za-z0-9._-]*")) throw new RuntimeConfigurationError("Choose the phone again.");
        if (!Link.installed()) throw new RuntimeConfigurationError("Open Phonebench once on this PC first.");
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    @Override public @NotNull SettingsEditor<ExternalSystemRunConfiguration> getConfigurationEditor() { return (SettingsEditor) new PhoneRunEditor(getProject()); }

    @Override public @Nullable String suggestedName() { return "Phonebench"; }

    @Override public void readExternal(@NotNull Element e) throws InvalidDataException {
        super.readExternal(e);
        Element p = e.getChild("phonebench");
        if (p == null) return;
        folder = p.getAttributeValue("folder", "");
        module = p.getAttributeValue("module", "");
        variant = p.getAttributeValue("variant", "debug");
        phone = p.getAttributeValue("phone", "");
    }
    @Override public void writeExternal(@NotNull Element e) throws WriteExternalException {
        super.writeExternal(e);
        e.addContent(new Element("phonebench").setAttribute("folder", folder).setAttribute("module", module).setAttribute("variant", variant).setAttribute("phone", phone));
    }
}
