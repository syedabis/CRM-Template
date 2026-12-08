import { NextRequest, NextResponse } from "next/server";
import { getSmtpTransporter } from "@/lib/email/mailer";
import { connectDB } from "@/lib/db";
import { ClientLead } from "@/models/ClientLead";
import { InternActivity } from "@/models/InternActivity";
import { salesStore } from "@/lib/salesStore";
import { getSession } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const { to, subject, body, leadId, companyName } = await req.json();

    if (!to || !String(to).trim()) {
      return NextResponse.json(
        { success: false, error: "Recipient email address is required." },
        { status: 400 }
      );
    }

    if (!subject || !String(subject).trim() || !body || !String(body).trim()) {
      return NextResponse.json(
        { success: false, error: "Subject and message body are required." },
        { status: 400 }
      );
    }

    const transporter = getSmtpTransporter();
    const fromEmail = process.env.SMTP_USER || "noreply@salesoutreach.ai";

    await transporter.sendMail({
      from: `"Sales Outreach Portal" <${fromEmail}>`,
      to: String(to).trim(),
      subject: String(subject).trim(),
      text: String(body),
    });

    const session = await getSession().catch(() => null);
    const actor = session?.username || "sales.admin";

    if (leadId) {
      try {
        await connectDB();
        const existing = await ClientLead.findById(leadId);
        if (existing && existing.status === "RESEARCHED") {
          existing.status = "OUTREACH_SENT";
          await existing.save();
        }
        await InternActivity.create({
          internUsername: actor,
          internName: actor,
          action: "OUTREACH_SENT",
          companyName: companyName || existing?.companyName || "Prospect",
          details: `Sent outreach email to ${to} — "${subject}"`,
        });
      } catch {
        const existing = salesStore.getClients().find((c) => c._id === leadId);
        if (existing && existing.status === "RESEARCHED") {
          salesStore.updateClient(leadId, { status: "OUTREACH_SENT" });
        }
        salesStore.addActivity({
          internUsername: actor,
          internName: actor,
          action: "OUTREACH_SENT",
          companyName: companyName || existing?.companyName || "Prospect",
          details: `Sent outreach email to ${to} — "${subject}"`,
        });
      }
    }

    return NextResponse.json({
      success: true,
      message: `Email sent to ${to}`,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    const status = message.includes("SMTP credentials not fully configured") ? 400 : 500;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}

