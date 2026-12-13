# مدار

منصة تجارة تفاعلية تحول صور المنتجات أو المشاهد إلى تجربة قابلة للتسوق. أضف نقاطًا على الصورة لعرض اسم المنتج وسعره ووصفه وخياراته، ثم انشر المشهد أو ضمّنه في متجرك.

## المتطلبات

- Node.js 24.12 أو أحدث
- مشروع Firebase مجهز بـ Authentication وFirestore
- مفتاح Gemini للميزات المدعومة بالذكاء الاصطناعي

## التشغيل المحلي

```bash
npm install
```

أنشئ ملف البيئة المحلي من القالب:

```bash
cp .env.example .env.local
```

أضف `GEMINI_API_KEY` إلى `.env.local`، وتأكد من إعداد Firebase في `firebase-applet-config.json`. ملف إعداد Firebase مخصص للعميل؛ لا تضع مفاتيح خدمة أو أسرارًا فيه.

```bash
npm run dev
```

يفتح التطبيق افتراضيًا على `http://localhost:3000`.

## الفحص والبناء

```bash
npm run lint
npm run build
npm start
```

## إعداد Firebase

راجع `firestore.rules` وطبّق القواعد على مشروع Firebase قبل استخدام التطبيق. لا ترفع `.env.local` أو بيانات الاعتماد الخاصة إلى Git. ملفات الصور المرفوعة محليًا تُحفظ في `data/uploads/` ولا تُضمّن في المستودع.
