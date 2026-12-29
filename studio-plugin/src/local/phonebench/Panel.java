package local.phonebench;

import com.intellij.execution.ProgramRunnerUtil;
import com.intellij.execution.RunManager;
import com.intellij.execution.RunnerAndConfigurationSettings;
import com.intellij.execution.executors.DefaultRunExecutor;
import com.intellij.icons.AllIcons;
import com.intellij.ide.impl.ProjectUtil;
import com.intellij.openapi.Disposable;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.application.ModalityState;
import com.intellij.openapi.project.Project;
import com.intellij.ui.CollectionListModel;
import com.intellij.ui.ColoredListCellRenderer;
import com.intellij.ui.SimpleTextAttributes;
import com.intellij.ui.components.JBList;
import com.intellij.ui.components.JBScrollPane;
import com.intellij.util.concurrency.AppExecutorUtil;
import com.intellij.util.ui.JBUI;
import com.intellij.util.ui.UIUtil;
import com.intellij.util.ui.components.BorderLayoutPanel;
import org.jetbrains.annotations.NotNull;

import javax.imageio.ImageIO;
import javax.swing.Box;
import javax.swing.BoxLayout;
import javax.swing.JButton;
import javax.swing.JComponent;
import javax.swing.JList;
import javax.swing.JPanel;
import javax.swing.JTextArea;
import javax.swing.ListSelectionModel;
import java.awt.BorderLayout;
import java.awt.Component;
import java.awt.Dimension;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.GridLayout;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

/** The Phonebench tool window: your phones, a live picture, and the Run button. */
final class Panel extends JPanel implements Disposable {
    private final Project project;
    private final BooleanSupplier visible;
    private final CollectionListModel<Link.Phone> model = new CollectionListModel<>();
    private final JBList<Link.Phone> list = new JBList<>(model);
    private final JTextArea message = new JTextArea();
    private final JButton help = new JButton();
    private final JButton run = new JButton("Build and Run", AllIcons.Actions.Execute);
    private final JButton power = new JButton("Start");
    private final JButton show = new JButton("Open Phonebench");
    private final Screen screen = new Screen();
    private final ScheduledFuture<?> poll;

    private Runnable helpAction = () -> { };
    private AndroidApp app;
    private boolean connected;
    private boolean filling;
    private long opening;

    Panel(Project project, BooleanSupplier visible) {
        super(new BorderLayout());
        this.project = project;
        this.visible = visible;

        message.setLineWrap(true);
        message.setWrapStyleWord(true);
        message.setEditable(false);
        message.setFocusable(false);
        message.setOpaque(false);
        message.setBorder(null);
        message.setFont(UIUtil.getLabelFont());
        help.addActionListener(e -> helpAction.run());
        run.addActionListener(e -> runApp());
        power.addActionListener(e -> { Link.Phone p = list.getSelectedValue(); if (p != null) tell(p.off() ? "start" : "stop", p.id()); });
        show.addActionListener(e -> openPhonebench());

        list.setSelectionMode(ListSelectionModel.SINGLE_SELECTION);
        list.getEmptyText().setText("No phones yet. Make one in Phonebench.");
        list.setCellRenderer(new ColoredListCellRenderer<>() {
            @Override protected void customizeCellRenderer(@NotNull JList<? extends Link.Phone> l, Link.Phone p, int i, boolean sel, boolean focus) {
                setIcon(PhoneRunType.ICON);
                append(p.name());
                if (!p.name().contains("Android")) append("  Android " + p.android(), SimpleTextAttributes.GRAYED_ATTRIBUTES);
                if (!p.off()) append(p.on() ? "  On" : "  Starting", new SimpleTextAttributes(SimpleTextAttributes.STYLE_PLAIN, UIUtil.getLabelSuccessForeground()));
                setBorder(JBUI.Borders.empty(4, 8));
            }
        });
        list.addListSelectionListener(e -> {
            if (e.getValueIsAdjusting() || filling) return;
            Link.Phone p = list.getSelectedValue();
            screen.set(null);
            if (p != null) tell("select", p.id());
            refreshButtons();
        });

        JPanel top = new JPanel();
        top.setLayout(new BoxLayout(top, BoxLayout.Y_AXIS));
        top.setBorder(JBUI.Borders.empty(10));
        for (JComponent c : new JComponent[]{message, help}) { c.setAlignmentX(Component.LEFT_ALIGNMENT); top.add(c); top.add(Box.createVerticalStrut(JBUI.scale(8))); }
        JPanel buttons = new JPanel(new GridLayout(0, 1, 0, JBUI.scale(4)));
        buttons.setAlignmentX(Component.LEFT_ALIGNMENT);
        buttons.add(run);
        JPanel pair = new JPanel(new GridLayout(1, 2, JBUI.scale(4), 0));
        pair.add(power);
        pair.add(show);
        buttons.add(pair);
        buttons.setMaximumSize(new Dimension(Integer.MAX_VALUE, buttons.getPreferredSize().height));
        top.add(buttons);

        JBScrollPane scroll = new JBScrollPane(list);
        scroll.setBorder(JBUI.Borders.customLine(com.intellij.ui.JBColor.border(), 1, 0, 1, 0));
        scroll.setPreferredSize(new Dimension(JBUI.scale(220), JBUI.scale(150)));
        BorderLayoutPanel lower = new BorderLayoutPanel().addToTop(scroll).addToCenter(screen);
        add(top, BorderLayout.NORTH);
        add(lower, BorderLayout.CENTER);

        show(null, "Looking for Phonebench...");
        poll = AppExecutorUtil.getAppScheduledExecutorService().scheduleWithFixedDelay(this::refresh, 0, 2, TimeUnit.SECONDS);
    }

    /** Runs on a background thread every two seconds while the panel is showing. */
    private void refresh() {
        if (!visible.getAsBoolean() || project.isDisposed()) return;
        String base = project.getBasePath();
        AndroidApp found = base == null ? null : AndroidApp.find(Path.of(base));
        Link.Status status = null;
        String problem = null;
        try { status = Link.status(); } catch (IOException | RuntimeException e) {
            if (e.getMessage() != null && e.getMessage().contains("out of date")) problem = e.getMessage();
        }
        BufferedImage image = null;
        if (status != null) {
            String id = status.selected();
            Link.Phone p = status.phones().stream().filter(x -> x.id().equals(id) && x.on()).findFirst().orElse(null);
            if (p != null) {
                try {
                    byte[] png = Link.screen(p.id());
                    if (png != null) image = ImageIO.read(new ByteArrayInputStream(png));
                } catch (IOException | RuntimeException ignored) { /* no picture this time */ }
            }
        }
        Link.Status s = status;
        String why = problem;
        BufferedImage picture = image;
        ApplicationManager.getApplication().invokeLater(() -> { app = found; show(s, why); screen.set(picture); }, ModalityState.any(), project.getDisposed());
    }

    private void show(Link.Status s, String problem) {
        connected = s != null;
        filling = true;
        if (s == null) model.removeAll();
        else if (!model.getItems().equals(s.phones())) model.replaceAll(s.phones());
        if (s != null) {
            for (int i = 0; i < model.getSize(); i++) if (model.getElementAt(i).id().equals(s.selected()) && list.getSelectedIndex() != i) list.setSelectedIndex(i);
        }
        filling = false;

        String text;
        String button = null;
        if (problem != null) text = problem;
        else if (!Link.installed()) text = "Open Phonebench once on this PC. It connects by itself after that.";
        else if (!connected) text = System.currentTimeMillis() - opening < 20000 ? "Opening Phonebench..." : "Phonebench is closed. Run opens it for you.";
        else if (app == null) {
            Path other = s.projects().stream().filter(p -> AndroidApp.read(p) != null).findFirst().orElse(null);
            text = "\"" + project.getName() + "\" is not an Android project, so there is no app to run.";
            if (other != null) {
                button = "Open " + other.getFileName();
                helpAction = () -> ProjectUtil.openOrImport(other, project, false);
            } else text += " Open your Android project in this window.";
        } else text = "Connected. Ready to run " + app.dir().getFileName() + ".";
        message.setText(text);
        help.setVisible(button != null);
        if (button != null) help.setText(button);
        refreshButtons();
    }

    private void refreshButtons() {
        Link.Phone p = list.getSelectedValue();
        run.setEnabled(app != null && Link.installed() && (!connected || p != null));
        power.setEnabled(connected && p != null);
        power.setText(p == null || p.off() ? "Start" : "Stop");
        show.setEnabled(Link.installed());
        show.setText(connected ? "Show Phonebench" : "Open Phonebench");
    }

    private void runApp() {
        RunnerAndConfigurationSettings settings = Setup.ensure(project);
        RunManager.getInstance(project).setSelectedConfiguration(settings);
        ProgramRunnerUtil.executeConfiguration(settings, DefaultRunExecutor.getRunExecutorInstance());
    }

    private void openPhonebench() {
        if (connected) { tell("show", ""); return; }
        opening = System.currentTimeMillis();
        message.setText("Opening Phonebench...");
        background(Link::open);
    }

    private interface Job { void run() throws IOException; }
    private void tell(String action, String id) { background(() -> Link.tell(action, id)); }
    private void background(Job job) {
        ApplicationManager.getApplication().executeOnPooledThread(() -> {
            try { job.run(); } catch (IOException | RuntimeException e) {
                ApplicationManager.getApplication().invokeLater(() -> message.setText(e.getMessage() == null ? "Phonebench did not answer." : e.getMessage()), ModalityState.any(), project.getDisposed());
            }
            refresh();
        });
    }

    @Override public void dispose() { poll.cancel(false); }

    /** What the selected phone is showing, scaled to fit. */
    private static final class Screen extends JComponent {
        private BufferedImage image;
        void set(BufferedImage next) { if (image != next) { image = next; repaint(); } }
        @Override protected void paintComponent(Graphics g) {
            if (image == null) return;
            int pad = JBUI.scale(12);
            double k = Math.min((getWidth() - 2.0 * pad) / image.getWidth(), (getHeight() - 2.0 * pad) / image.getHeight());
            if (k <= 0) return;
            int w = (int) (image.getWidth() * k);
            int h = (int) (image.getHeight() * k);
            Graphics2D g2 = (Graphics2D) g.create();
            g2.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            g2.drawImage(image, (getWidth() - w) / 2, pad, w, h, null);
            g2.dispose();
        }
    }
}
