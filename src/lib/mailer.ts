import nodemailer from "nodemailer";

function getTransport() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

function logToConsole(email: string, code: string) {
  console.log(
    `\n📧 OTP login code for ${email}: ${code}\n   (console mailer — set NODE_ENV=production to send real email)\n`
  );
}

export async function sendOtpEmail(email: string, code: string) {
  if (process.env.NODE_ENV !== "production") {
    logToConsole(email, code);
    return;
  }

  const transport = getTransport();
  await transport.sendMail({
    from: process.env.SMTP_FROM ?? process.env.SMTP_USER,
    to: email,
    subject: `${code} is your Achieve login code`,
    text: `Your login code is ${code}. It expires in 10 minutes.`,
    html: `<p>Your login code is <strong style="font-size:20px">${code}</strong>.</p><p>It expires in 10 minutes.</p>`,
  });
}
