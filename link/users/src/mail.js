const nodemailer = require('nodemailer');

function createMailer() {
  if (process.env.NODE_ENV === 'production' && !process.env.SMTP_USER) {
    throw new Error('SMTP_USER is required in production (log mailer is dev-only)');
  }
  if (process.env.NODE_ENV === 'production' && process.env.MAIL_MODE === 'log') {
    throw new Error('MAIL_MODE=log is forbidden in production (would print auth codes to logs)');
  }
  if (process.env.MAIL_MODE === 'log' || !process.env.SMTP_USER) {
    return {
      async sendCode(email, code) {
        console.log(`[mail:log] to=${email} code=${code}`);
        return { logged: true };
      },
      async sendPriceDrop(email, info) {
        console.log(`[mail:log] price-drop to=${email} product=${info.tenant}/${info.productId} ${info.oldPrice} -> ${info.newPrice}`);
        return { logged: true };
      },
    };
  }
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: true,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  const from = process.env.MAIL_FROM || process.env.SMTP_USER;
  return {
    async sendCode(email, code) {
      await transporter.sendMail({
        from,
        to: email,
        subject: '【テーマ on アイテム】ログインコード',
        text: `ログインコードは ${code} です。10分以内に入力してください。\n心当たりがない場合はこのメールを無視してください。`,
      });
      return { sent: true };
    },
    async sendPriceDrop(email, info) {
      const yen = (n) => `¥${Number(n).toLocaleString('ja-JP')}`;
      await transporter.sendMail({
        from,
        to: email,
        subject: `【テーマ on アイテム】値下がり通知：${info.name}`,
        text: [
          `いいねした商品が値下がりしました。`,
          ``,
          `${info.name}`,
          `${yen(info.oldPrice)} → ${yen(info.newPrice)}`,
          ``,
          `商品ページ： https://go.parumenn.com/${info.tenant}/`,
          ``,
          `このメールは、設定で「値下がり通知メール」を有効にした方にお送りしています。`,
        ].join('\n'),
      });
      return { sent: true };
    },
  };
}

module.exports = { createMailer };
