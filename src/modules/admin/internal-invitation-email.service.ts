import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InternalRole } from "@prisma/client";

const roleLabels: Record<InternalRole, string> = {
  MANAGER: "Manager",
  MODERATOR: "Modérateur",
  FINANCE: "Finance",
  ADMIN: "Administrateur",
  SUPER_ADMIN: "Super-administrateur",
};

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

@Injectable()
export class InternalInvitationEmailService {
  constructor(private readonly config: ConfigService) {}

  async sendInvitation(input: {
    email: string;
    role: InternalRole;
    token: string;
  }) {
    const apiKey = this.config.get<string>("RESEND_API_KEY")?.trim();
    const from = this.config.get<string>("MAIL_FROM")?.trim();
    const frontendUrl = (
      this.config.get<string>("ADMIN_FRONTEND_URL") ??
      this.config.get<string>("FRONTEND_URL")
    )?.trim();

    if (!apiKey || !from || !frontendUrl) {
      throw new ServiceUnavailableException(
        "Internal staff invitation email is not configured",
      );
    }

    const invitationUrl = `${frontendUrl.replace(/\/$/, "")}/invitation-staff?token=${encodeURIComponent(input.token)}`;
    const role = escapeHtml(roleLabels[input.role]);
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.email],
        subject: "Invitation à rejoindre l'équipe Agence Rose",
        text: `Vous êtes invité(e) à rejoindre l'équipe interne Agence Rose comme ${roleLabels[input.role]}. Cette invitation expire dans 7 jours : ${invitationUrl}`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#242424">
            <h1 style="font-size:24px">Rejoignez l'équipe Agence Rose</h1>
            <p>Vous avez été invité(e) avec le rôle <strong>${role}</strong>.</p>
            <p style="margin:28px 0">
              <a href="${invitationUrl}" style="background:#e91e63;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700">Créer mon compte</a>
            </p>
            <p style="font-size:13px;color:#666">Cette invitation expire dans 7 jours. Si vous ne reconnaissez pas cette invitation, ignorez cet email.</p>
          </div>
        `,
      }),
    });

    if (!response.ok) {
      const providerPayload = await response.text().catch(() => "");
      let providerMessage = "The staff invitation email could not be sent";
      try {
        const parsed = JSON.parse(providerPayload) as { message?: string; name?: string };
        providerMessage = parsed.message ?? parsed.name ?? providerMessage;
      } catch {
        if (providerPayload.trim()) providerMessage = providerPayload.slice(0, 300);
      }
      throw new BadGatewayException(providerMessage);
    }
  }
}
