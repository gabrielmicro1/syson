import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.eclipse.xtext.diagnostics.Severity;
import org.eclipse.xtext.validation.Issue;
import org.omg.sysml.interactive.SysMLInteractive;
import org.omg.sysml.interactive.SysMLInteractiveResult;

/** Parse and validate SysML v2 files with the OMG Pilot implementation, as the platform does.
 *  Usage: java -cp <kernel-all.jar>;<dir> PilotCheck <sysml.library dir> <file.sysml>...
 *  Prints one line per issue: <file>:<line>:<column>: <error|warning>: <message>; exit 1 on an error. */
public class PilotCheck {
    public static void main(String[] args) throws Exception {
        SysMLInteractive pilot = SysMLInteractive.createInstance();
        pilot.loadLibrary(args[0]);
        int errors = 0, warnings = 0;
        for (int i = 1; i < args.length; i++) {
            String text = Files.readString(Path.of(args[i]));
            SysMLInteractiveResult r = pilot.process(text);
            if (r.getException() != null) {
                System.out.println(args[i] + ":0:0: error: " + r.getException());
                errors++;
                continue;
            }
            List<Issue> issues = r.getIssues();
            for (Issue is : issues) {
                boolean err = is.getSeverity() == Severity.ERROR;
                if (err) errors++; else if (is.getSeverity() == Severity.WARNING) warnings++; else continue;
                System.out.println(args[i] + ":" + is.getLineNumber() + ":" + is.getColumn() + ": "
                        + (err ? "error" : "warning") + ": " + is.getMessage().replace('\n', ' '));
            }
        }
        System.out.println("pilot: " + errors + " error(s), " + warnings + " warning(s)");
        System.exit(errors > 0 ? 1 : 0);
    }
}
