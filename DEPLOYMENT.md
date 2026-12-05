# دليل التثبيت والتشغيل والنشر على AlwaysData — TeleRelay

## 1. المتطلبات الأساسية
- **Node.js 22+** (أو Node.js 20 مع `npx tsx server.ts`)
- **MySQL 8.0+** أو **MariaDB 10.6+** (يوفرها AlwaysData مباشرة)
- حساب مطوّر في Google Cloud لإعداد OAuth 2.0
- مفاتيح Telegram API (`API_ID` و `API_HASH`) من `https://my.telegram.org/apps`
- خادم SMTP لإرسال روابط دخول الأدمن المؤقتة

---

## 2. تثبيت الحزم (Dependencies)
```bash
npm install
```

---

## 3. إنشاء مفاتيح التشفير والجلسات (32+ bytes)
نفّذ الأمر التالي لإنشاء `SESSION_SECRET` و `ENCRYPTION_KEY`:
```bash
node -e "console.log('SESSION_SECRET=' + require('crypto').randomBytes(32).toString('hex')); console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'));"
```
> لا تحفظ هذه المفاتيح داخل الكود أو ترفع ملف `.env` إلى GitHub.

---

## 4. إعداد قاعدة البيانات MySQL
1. أنشئ قاعدة بيانات جديدة ومستخدمًا لها من لوحة تحكم AlwaysData (`Databases > MySQL`).
2. استورد ملف الترحيل الأساسي:
```bash
mysql -h <DATABASE_HOST> -u <DATABASE_USER> -p <DATABASE_NAME> < migrations/001_init.sql
```
*(كما يقوم الخادم بالتحقق من وجود الجداول تلقائيًا عند بدء التشغيل إذا كانت صلاحيات `CREATE TABLE` مفعلة).*

---

## 5. إعداد Google OAuth 2.0
1. افتح Google Cloud Console وانتقل إلى **APIs & Services > Credentials**.
2. أنشئ **OAuth 2.0 Client ID** من نوع **Web application**.
3. أضف Redirect URI المطابق تمامًا لبيئة الاستضافة:
   ```
   https://your-domain.alwaysdata.net/api/auth/google/callback
   ```
4. ضع `GOOGLE_CLIENT_ID` و `GOOGLE_CLIENT_SECRET` و `GOOGLE_CALLBACK_URL` في `.env`.

---

## 6. إعداد Telegram MTProto API
1. سجل الدخول إلى `https://my.telegram.org/apps`.
2. أنشئ تطبيقًا جديدًا واحصل على `App api_id` و `App api_hash`.
3. أضف القيم إلى `TELEGRAM_API_ID` و `TELEGRAM_API_HASH` في `.env`.

---

## 7. إعداد SMTP
في لوحة AlwaysData (`Emails`) أو أي مزود SMTP موثوق، احصل على:
- `SMTP_HOST` (مثال: `smtp-youraccount.alwaysdata.net`)
- `SMTP_PORT` (`587` أو `465`)
- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_FROM`
- `ADMIN_EMAIL` (البريد الوحيد المخول لطلب رابط `/login-admin`)

---

## 8. البناء والنشر على AlwaysData
1. ارفع ملفات المشروع (دون `node_modules` ودون `.env`).
2. أنشئ ملف `.env` على الخادم استنادًا إلى `.env.example`.
3. نفّذ:
   ```bash
   npm install --production=false
   npm run build
   ```
4. في لوحة AlwaysData (`Web > Sites > Add a site > Type: Node.js`):
   - **Command**: `npm start` (أو `node server.ts`؛ السيرفر يقرأ `process.env.PORT` ويشغّل على `0.0.0.0` تلقائيًا).
   - **Working directory**: مسار مجلد المشروع.
   - فعّل **HTTPS** (Let's Encrypt) وتأكد من ضبط `APP_URL=https://your-domain.com` و `TRUST_PROXY=1`.
