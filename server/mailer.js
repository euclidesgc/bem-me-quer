import nodemailer from 'nodemailer';

export function createMailer({ host, port, user, pass, from, replyTo }) {
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user, pass },
    connectionTimeout: 10000,
    socketTimeout: 15000,
  });
  return (email, code) =>
    transport.sendMail({
      from: from || user,
      replyTo,
      to: { name: '', address: email },
      subject: `${code} é o seu código do Bem-me-quer`,
      text: `Seu código para entrar no Bem-me-quer é ${code}.\n\nEle vale por 10 minutos. Se não foi você quem pediu, ignore este e-mail e não passe o código a ninguém.\n`,
    });
}
