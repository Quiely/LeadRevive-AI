# Draws site/og-image.png (1200x630), the picture shown when leadrevive.uk is shared on social media or in chat apps.
# Run from the repo root:  powershell -ExecutionPolicy Bypass -File scripts/make-og-image.ps1
Add-Type -AssemblyName System.Drawing
$w = 1200; $h = 630
$bmp = New-Object System.Drawing.Bitmap $w, $h
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'
function Color($hex) { [System.Drawing.ColorTranslator]::FromHtml($hex) }
$g.Clear((Color '#0b0e0d'))
$lime = Color '#c0fa70'; $text = Color '#f1f5ef'; $muted = Color '#acb9b0'

# Logo mark (same path as the site's SVG, scaled 3x)
$pen = New-Object System.Drawing.Pen $lime, 7
$pen.StartCap = 'Round'; $pen.EndCap = 'Round'; $pen.LineJoin = 'Round'
$s = 3; $ox = 80; $oy = 80
function P($x, $y) { New-Object System.Drawing.PointF (($ox + $x * $s), ($oy + $y * $s)) }
$g.DrawLines($pen, [System.Drawing.PointF[]]@((P 5 6), (P 5 26), (P 25 26)))
$g.DrawLines($pen, [System.Drawing.PointF[]]@((P 10 20), (P 16 13), (P 20 16), (P 27 6)))
$g.DrawLines($pen, [System.Drawing.PointF[]]@((P 20 6), (P 27 6), (P 27 13)))

$brand = New-Object System.Drawing.Font 'Segoe UI Semibold', 34
$g.DrawString('LeadRevive', $brand, (New-Object System.Drawing.SolidBrush $text), 190, 100)
$bw = $g.MeasureString('LeadRevive', $brand).Width
$g.DrawString('AI', $brand, (New-Object System.Drawing.SolidBrush $lime), (190 + $bw - 6), 100)

$title = New-Object System.Drawing.Font 'Segoe UI Semibold', 66
$g.DrawString('Every enquiry deserves', $title, (New-Object System.Drawing.SolidBrush $text), 72, 230)
$g.DrawString('a reply.', $title, (New-Object System.Drawing.SolidBrush $lime), 72, 330)

$sub = New-Object System.Drawing.Font 'Segoe UI', 23
$g.DrawString('Capture enquiries, approve reply drafts and keep every follow-up in sight.', $sub, (New-Object System.Drawing.SolidBrush $muted), 80, 470)
$g.DrawString('For prestige car dealers, estate agents and agencies  ' + [char]0x00B7 + '  leadrevive.uk', $sub, (New-Object System.Drawing.SolidBrush $muted), 80, 520)

$out = Join-Path (Get-Location) 'site\og-image.png'
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
"wrote $out"
