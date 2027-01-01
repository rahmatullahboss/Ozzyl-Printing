namespace OzzylPrintingDesktop;

internal sealed class PairingDialog : Form
{
    private readonly TextBox _codeBox;
    public string PairingCode => _codeBox.Text.Trim().ToUpperInvariant();

    public PairingDialog()
    {
        Text = $"ওজিল প্রিন্টিং v{AppPaths.AgentVersion} — দোকানের সাথে যুক্ত করুন";
        Size = new Size(440, 240);
        StartPosition = FormStartPosition.CenterParent;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        BackColor = Color.White;

        var lbl = new Label
        {
            Text = "ড্যাশবোর্ডের 'ডিভাইস' ট্যাব থেকে পাওয়া ৬ অক্ষরের পেয়ারিং কোড দিন:",
            Location = new Point(22, 20),
            Size = new Size(380, 42),
            Font = new Font("Segoe UI", 10f)
        };
        Controls.Add(lbl);

        _codeBox = new TextBox
        {
            Location = new Point(22, 68),
            Size = new Size(380, 38),
            Font = new Font("Consolas", 18f, FontStyle.Bold),
            CharacterCasing = CharacterCasing.Upper,
            MaxLength = 8,
            TextAlign = HorizontalAlignment.Center
        };
        Controls.Add(_codeBox);

        var okBtn = new Button
        {
            Text = "যুক্ত করুন",
            Location = new Point(272, 134),
            Size = new Size(130, 38),
            BackColor = Color.FromArgb(13, 122, 95),
            ForeColor = Color.White,
            FlatStyle = FlatStyle.Flat,
            Font = new Font("Segoe UI", 10f, FontStyle.Bold),
            DialogResult = DialogResult.OK,
            Cursor = Cursors.Hand
        };
        okBtn.FlatAppearance.BorderSize = 0;
        Controls.Add(okBtn);

        var cancelBtn = new Button
        {
            Text = "বাতিল",
            Location = new Point(160, 134),
            Size = new Size(100, 38),
            BackColor = Color.FromArgb(243, 244, 246),
            ForeColor = Color.FromArgb(17, 19, 24),
            FlatStyle = FlatStyle.Flat,
            Font = new Font("Segoe UI", 10f),
            DialogResult = DialogResult.Cancel,
            Cursor = Cursors.Hand
        };
        cancelBtn.FlatAppearance.BorderSize = 0;
        Controls.Add(cancelBtn);

        AcceptButton = okBtn;
        CancelButton = cancelBtn;
    }
}
