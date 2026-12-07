/**
 * Correo transaccional (recuperar contraseña).
 *  - "console": imprime el correo en la terminal (solo desarrollo; prohibido en producción).
 *  - "ses": Amazon SES v2 (credenciales por la cadena estándar de AWS: rol IAM o variables AWS_*).
 */
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailProvider {
  readonly name: string;
  send(msg: EmailMessage): Promise<void>;
}

export class ConsoleEmailProvider implements EmailProvider {
  readonly name = "console";
  async send(msg: EmailMessage): Promise<void> {
    if (env.NODE_ENV === "test") return;
    // Se usa console a propósito: es la "bandeja de entrada" de desarrollo.
    console.log(
      [
        "",
        "──────────── Correo (EMAIL_PROVIDER=console) ────────────",
        `Para:    ${msg.to}`,
        `Asunto:  ${msg.subject}`,
        "",
        msg.text,
        "────────────────────────────────────────────────────────────",
        "",
      ].join("\n"),
    );
  }
}

export class SesEmailProvider implements EmailProvider {
  readonly name = "ses";
  private readonly client: SESv2Client;

  constructor(
    region: string,
    private readonly from: string,
  ) {
    this.client = new SESv2Client({ region });
  }

  async send(msg: EmailMessage): Promise<void> {
    await this.client.send(
      new SendEmailCommand({
        FromEmailAddress: this.from,
        Destination: { ToAddresses: [msg.to] },
        Content: {
          Simple: {
            Subject: { Data: msg.subject, Charset: "UTF-8" },
            Body: {
              Text: { Data: msg.text, Charset: "UTF-8" },
              ...(msg.html ? { Html: { Data: msg.html, Charset: "UTF-8" } } : {}),
            },
          },
        },
      }),
    );
  }
}

let provider: EmailProvider | null = null;

export function getEmailProvider(): EmailProvider {
  if (!provider) {
    provider = env.EMAIL_PROVIDER === "ses" ? new SesEmailProvider(env.AWS_REGION, env.EMAIL_FROM) : new ConsoleEmailProvider();
  }
  return provider;
}

/** Envía sin lanzar: un fallo de correo se registra pero no rompe la petición. */
export async function sendEmailSafe(msg: EmailMessage): Promise<boolean> {
  try {
    await getEmailProvider().send(msg);
    return true;
  } catch (err) {
    logger.error({ err, provider: getEmailProvider().name }, "no se pudo enviar el correo");
    return false;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

export function passwordResetEmail(to: string, name: string, link: string): EmailMessage {
  const text = [
    `Hola ${name},`,
    "",
    "Recibimos una solicitud para cambiar la contraseña de tu cuenta en Arrox.",
    "Abre este enlace (vale por 1 hora):",
    link,
    "",
    "Si no fuiste tú, ignora este correo: tu contraseña sigue igual.",
    "",
    "— Equipo Arrox",
  ].join("\n");
  const html = `<p>Hola ${escapeHtml(name)},</p>
<p>Recibimos una solicitud para cambiar la contraseña de tu cuenta en Arrox.</p>
<p><a href="${escapeHtml(link)}">Cambiar mi contraseña</a> (vale por 1 hora)</p>
<p>Si no fuiste tú, ignora este correo: tu contraseña sigue igual.</p>
<p>— Equipo Arrox</p>`;
  return { to, subject: "Cambia tu contraseña de Arrox", text, html };
}
