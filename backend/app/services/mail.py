import smtplib
from email.message import EmailMessage

from app.core.config import get_settings
from app.services.activity import record_error


def mail_configured() -> bool:
    s = get_settings()
    return bool(s.smtp_host and s.smtp_from)


def send_mail(
    to: str,
    subject: str,
    body: str,
    attachments: list[tuple[str, bytes, str]] | None = None,
) -> bool:
    s = get_settings()
    if not mail_configured():
        return False
    message = EmailMessage()
    message["From"] = s.smtp_from
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    for filename, content, media_type in attachments or []:
        maintype, _, subtype = media_type.partition("/")
        message.add_attachment(content, maintype=maintype or "application", subtype=subtype or "octet-stream", filename=filename)
    try:
        if s.smtp_port == 465:
            server = smtplib.SMTP_SSL(s.smtp_host, s.smtp_port, timeout=15)
        else:
            server = smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=15)
        with server:
            if s.smtp_port != 465 and s.smtp_starttls:
                server.starttls()
            if s.smtp_username:
                server.login(s.smtp_username, s.smtp_password.get_secret_value())
            server.send_message(message)
        return True
    except (OSError, smtplib.SMTPException) as exc:
        record_error("mail", f"Email delivery failed ({type(exc).__name__}).")
        return False
