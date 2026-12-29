package local.phonebench;

import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.application.ModalityState;
import com.intellij.openapi.fileChooser.FileChooserDescriptorFactory;
import com.intellij.openapi.options.SettingsEditor;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.ui.ComboBox;
import com.intellij.openapi.ui.TextFieldWithBrowseButton;
import com.intellij.ui.components.JBTextField;
import com.intellij.util.ui.FormBuilder;
import org.jetbrains.annotations.NotNull;

import javax.swing.JComponent;
import java.io.IOException;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;

/** The form shown in Edit Configurations. */
final class PhoneRunEditor extends SettingsEditor<PhoneRun> {
    private static final Link.Phone ANY = new Link.Phone("", "The one selected in Phonebench", "", "off", "");
    private final Project project;
    private final TextFieldWithBrowseButton folder = new TextFieldWithBrowseButton();
    private final ComboBox<String> module = new ComboBox<>();
    private final JBTextField variant = new JBTextField();
    private final ComboBox<Link.Phone> phone = new ComboBox<>();

    PhoneRunEditor(Project project) {
        this.project = project;
        folder.addBrowseFolderListener(project, FileChooserDescriptorFactory.createSingleFolderDescriptor().withTitle("Choose an Android Project"));
        folder.getTextField().getDocument().addDocumentListener(new com.intellij.ui.DocumentAdapter() {
            @Override protected void textChanged(@NotNull javax.swing.event.DocumentEvent e) { fillModules((String) module.getSelectedItem()); }
        });
        if (folder.getTextField() instanceof JBTextField t) t.getEmptyText().setText("The project that is open");
        module.setEditable(false);
    }

    private void fillModules(String keep) {
        AndroidApp app = null;
        try {
            String f = folder.getText().trim();
            app = f.isEmpty() ? (project.getBasePath() == null ? null : AndroidApp.find(Path.of(project.getBasePath()))) : AndroidApp.read(Path.of(f));
        } catch (InvalidPathException ignored) { /* still typing */ }
        module.removeAllItems();
        if (app != null) app.modules().forEach(module::addItem);
        if (keep != null) module.setSelectedItem(keep);
        if (module.getSelectedItem() == null && module.getItemCount() > 0) module.setSelectedIndex(0);
    }

    @Override protected void resetEditorFrom(@NotNull PhoneRun c) {
        folder.setText(c.folder);
        fillModules(c.module);
        variant.setText(c.variant);
        phone.removeAllItems();
        phone.addItem(ANY);
        if (!c.phone.isEmpty()) {
            phone.addItem(new Link.Phone(c.phone, c.phone.replace('_', ' '), "", "off", ""));
            phone.setSelectedIndex(1);
        }
        ApplicationManager.getApplication().executeOnPooledThread(() -> {
            try {
                Link.Status s = Link.status();
                ApplicationManager.getApplication().invokeLater(() -> {
                    Link.Phone now = (Link.Phone) phone.getSelectedItem();
                    phone.removeAllItems();
                    phone.addItem(ANY);
                    s.phones().forEach(phone::addItem);
                    for (int i = 0; i < phone.getItemCount(); i++) if (now != null && phone.getItemAt(i).id().equals(now.id())) phone.setSelectedIndex(i);
                }, ModalityState.any());
            } catch (IOException | RuntimeException ignored) { /* Phonebench is closed; the saved choice stays */ }
        });
    }

    @Override protected void applyEditorTo(@NotNull PhoneRun c) {
        c.folder = folder.getText().trim();
        c.module = module.getSelectedItem() == null ? "" : (String) module.getSelectedItem();
        c.variant = variant.getText().trim();
        c.phone = phone.getSelectedItem() == null ? "" : ((Link.Phone) phone.getSelectedItem()).id();
    }

    @Override protected @NotNull JComponent createEditor() {
        return FormBuilder.createFormBuilder()
            .addLabeledComponent("Phone:", phone)
            .addLabeledComponent("Module:", module)
            .addLabeledComponent("Build variant:", variant)
            .addLabeledComponent("Project folder:", folder)
            .getPanel();
    }
}
