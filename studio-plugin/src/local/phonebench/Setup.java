package local.phonebench;

import com.intellij.execution.RunManager;
import com.intellij.execution.RunnerAndConfigurationSettings;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.project.DumbAware;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.startup.ProjectActivity;
import kotlin.Unit;
import kotlin.coroutines.Continuation;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;
import org.jetbrains.plugins.gradle.service.execution.GradleRunConfiguration;

import java.nio.file.Path;

/** Puts Phonebench in the run menu of every Android project that is opened. */
public final class Setup implements ProjectActivity, DumbAware {
    @Override public @Nullable Object execute(@NotNull Project project, @NotNull Continuation<? super Unit> done) {
        String base = project.getBasePath();
        if (base != null && AndroidApp.find(Path.of(base)) != null) {
            ApplicationManager.getApplication().invokeLater(() -> ensure(project), project.getDisposed());
        }
        return Unit.INSTANCE;
    }

    /** The project's Phonebench entry, created if it is missing. */
    static RunnerAndConfigurationSettings ensure(Project project) {
        RunManager runs = RunManager.getInstance(project);
        // The entry that Phonebench itself wrote before this plugin existed.
        for (RunnerAndConfigurationSettings s : runs.getAllSettings()) {
            if (s.getConfiguration() instanceof GradleRunConfiguration g && !(g instanceof PhoneRun)
                && "Phonebench".equals(s.getName()) && g.getSettings().getTaskNames().contains("phonebenchRun")) runs.removeConfiguration(s);
        }
        for (RunnerAndConfigurationSettings s : runs.getAllSettings()) if (s.getConfiguration() instanceof PhoneRun) return s;
        RunnerAndConfigurationSettings made = runs.createConfiguration("Phonebench", PhoneRunType.get().factory());
        runs.addConfiguration(made);
        if (runs.getSelectedConfiguration() == null) runs.setSelectedConfiguration(made);
        return made;
    }
}
