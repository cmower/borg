using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Windows.Forms;

static class Borg {
    [STAThread]
    static int Main(string[] args) {
        try {
            string app = AppDomain.CurrentDomain.BaseDirectory;
            var start = new ProcessStartInfo(Path.Combine(app, "runtime", "node.exe"));
            start.Arguments = "\"" + Path.Combine(app, "launcher.mjs") + "\" " + (args.Length > 0 && args[0] == "--stop" ? "--stop" : "--launch");
            start.WorkingDirectory = app;
            start.UseShellExecute = false;
            start.CreateNoWindow = true;
            start.RedirectStandardError = true;
            start.RedirectStandardOutput = true;
            start.StandardErrorEncoding = Encoding.UTF8;
            using(var process = new Process {StartInfo = start}) {
                var error = new StringBuilder();
                process.ErrorDataReceived += (sender, e) => {if(e.Data != null) error.AppendLine(e.Data);};
                process.OutputDataReceived += (sender, e) => {};
                process.Start();
                process.BeginErrorReadLine();
                process.BeginOutputReadLine();
                process.WaitForExit();
                if(process.ExitCode != 0) throw new Exception(error.ToString());
                return 0;
            }
        } catch(Exception e) {
            MessageBox.Show(e.Message, "Borg could not start", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
