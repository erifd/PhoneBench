package local.phonebench;

import com.intellij.execution.configurations.ConfigurationFactory;
import com.intellij.execution.configurations.ConfigurationType;
import com.intellij.execution.configurations.ConfigurationTypeUtil;
import com.intellij.execution.configurations.RunConfiguration;
import com.intellij.openapi.project.DumbAware;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.util.IconLoader;
import org.jetbrains.annotations.NotNull;

import javax.swing.Icon;

/** "Phonebench" in the Add New Configuration list. */
public final class PhoneRunType implements ConfigurationType, DumbAware {
    static final Icon ICON = IconLoader.getIcon("/icons/phonebench.svg", PhoneRunType.class);

    private final ConfigurationFactory factory = new ConfigurationFactory(this) {
        @Override public @NotNull String getId() { return "Phonebench"; }
        @Override public @NotNull RunConfiguration createTemplateConfiguration(@NotNull Project project) { return new PhoneRun(project, this, "Phonebench"); }
        @Override public boolean isEditableInDumbMode() { return true; }
    };

    static PhoneRunType get() { return ConfigurationTypeUtil.findConfigurationType(PhoneRunType.class); }
    ConfigurationFactory factory() { return factory; }

    @Override public @NotNull String getDisplayName() { return "Phonebench"; }
    @Override public String getConfigurationTypeDescription() { return "Build the app and run it on a phone in Phonebench"; }
    @Override public Icon getIcon() { return ICON; }
    @Override public @NotNull String getId() { return "PhonebenchRun"; }
    @Override public ConfigurationFactory[] getConfigurationFactories() { return new ConfigurationFactory[]{factory}; }
}
