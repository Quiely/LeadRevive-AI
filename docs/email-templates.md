# Supabase auth email templates

Set in the dashboard: Authentication → Emails → Templates. Both include the **sign-in code** (8 digits on this project; Authentication → Providers → Email → OTP length) (`{{ .Token }}`), so people can read the email on their phone and type the code into the app on another device (`CloudBackend.verifyCode`), as well as the link.

## Magic link or OTP

**Subject:** `Your LeadRevive sign-in code: {{ .Token }}`

```html
<h2>Sign in to LeadRevive AI</h2>
<p>Your sign-in code is:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px;margin:16px 0">{{ .Token }}</p>
<p>Type this code into LeadRevive, or open the link below on the computer you're signing in on.</p>
<p><a href="{{ .ConfirmationURL }}">Sign in to LeadRevive</a></p>
<p style="color:#666;font-size:13px">The code and link work once and expire soon. If you didn't ask to sign in, you can ignore this email.</p>
```

## Confirm sign up (first sign-in of a new address)

**Subject:** `Your LeadRevive code: {{ .Token }}`

```html
<h2>Welcome to LeadRevive AI</h2>
<p>Your code to confirm your email and sign in:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px;margin:16px 0">{{ .Token }}</p>
<p>Type this code into LeadRevive, or open the link below on the computer you're signing in on.</p>
<p><a href="{{ .ConfirmationURL }}">Confirm and sign in</a></p>
<p style="color:#666;font-size:13px">The code and link work once and expire soon. If you didn't sign up, you can ignore this email.</p>
```
