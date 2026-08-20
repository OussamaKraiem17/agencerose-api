import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

@Injectable()
export class EmailVerificationEmailService {
  constructor(private readonly config: ConfigService) {}

  async sendVerificationCode(input: {
    email: string;
    firstName: string;
    code: string;
    expiresInMinutes: number;
  }) {
    const apiKey = this.config.get<string>("RESEND_API_KEY")?.trim();
    const from = this.config.get<string>("MAIL_FROM")?.trim();

    if (!apiKey || !from) {
      throw new ServiceUnavailableException(
        "Email verification is not configured",
      );
    }

    const firstName = escapeHtml(input.firstName);
    const code = escapeHtml(input.code);
    let response: Response;
    try {
      response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [input.email],
          subject: `${input.code} - Vérifiez votre adresse email AgenceRose`,
          text: `Bonjour ${input.firstName}, votre code de vérification AgenceRose est ${input.code}. Il expire dans ${input.expiresInMinutes} minutes.`,
          html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#242424">
            <h1 style="font-size:24px">Vérifiez votre adresse email</h1>
            <p>Bonjour ${firstName},</p>
            <p>Saisissez ce code pour terminer la création de votre compte AgenceRose :</p>
            <div style="margin:28px 0;padding:18px;text-align:center;background:#fff1f5;border-radius:12px;font-size:32px;font-weight:700;letter-spacing:10px;color:#e91e63">${code}</div>
            <p style="font-size:13px;color:#666">Ce code expire dans ${input.expiresInMinutes} minutes. Si vous n'avez pas créé ce compte, ignorez cet email.</p>
          </div>
        `,
        }),
      });
    } catch {
      throw new BadGatewayException(
        "The verification email provider is unavailable",
      );
    }

    if (!response.ok) {
      const providerPayload = await response.text().catch(() => "");
      let providerMessage = "The verification email could not be sent";
      try {
        const parsed = JSON.parse(providerPayload) as {
          message?: string;
          name?: string;
        };
        providerMessage = parsed.message ?? parsed.name ?? providerMessage;
      } catch {
        if (providerPayload.trim()) {
          providerMessage = providerPayload.slice(0, 300);
        }
      }
      throw new BadGatewayException(providerMessage);
    }
  }
}
