import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AgencyMemberRole } from "@prisma/client";

const roleLabels: Record<AgencyMemberRole, string> = {
  ADMIN: "Administrateur agence",
  MANAGER: "Manager",
  AGENT: "Agent",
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
export class AgencyInvitationEmailService {
  constructor(private readonly config: ConfigService) {}

  async sendInvitation(input: {
    email: string;
    agencyName: string;
    role: AgencyMemberRole;
    token: string;
  }) {
    const apiKey = this.config.get<string>("RESEND_API_KEY")?.trim();
    const from = this.config.get<string>("MAIL_FROM")?.trim();
    const frontendUrl = this.config.get<string>("FRONTEND_URL")?.trim();
    if (!apiKey || !from || !frontendUrl) {
      throw new ServiceUnavailableException(
        "Agency invitation email is not configured",
      );
    }

    const invitationUrl = `${frontendUrl.replace(/\/$/, "")}/invitation-agence?token=${encodeURIComponent(input.token)}`;
    const agencyName = escapeHtml(input.agencyName);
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
        subject: `Invitation à rejoindre ${input.agencyName} sur AgenceRose`,
        text: `Vous êtes invité(e) à rejoindre ${input.agencyName} comme ${roleLabels[input.role]}. Acceptez l'invitation dans les 7 jours : ${invitationUrl}`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#242424">
            <h1 style="font-size:24px">Rejoignez ${agencyName} sur AgenceRose</h1>
            <p>Vous avez été invité(e) à rejoindre l'équipe avec le rôle <strong>${role}</strong>.</p>
            <p style="margin:28px 0">
              <a href="${invitationUrl}" style="background:#e91e63;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700">Accepter l'invitation</a>
            </p>
            <p style="font-size:13px;color:#666">Cette invitation expire dans 7 jours. Si vous ne connaissez pas cette agence, ignorez cet email.</p>
          </div>
        `,
      }),
    });

    if (!response.ok) {
      throw new BadGatewayException("The invitation email could not be sent");
    }
  }
}
