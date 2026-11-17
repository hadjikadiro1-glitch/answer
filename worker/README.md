# answer — AI proxy (Cloudflare Worker)

الخادم الوسيط يخبّي مفتاح Anthropic ويحدّ الاستخدام لكل جهاز.

## الإعداد من الهاتف (بدون حاسوب)
1. سجّل في dash.cloudflare.com (مجاني).
2. Workers & Pages > Create > Create Worker > الاسم `answer-ai` > Deploy.
3. اضغط Edit code، امسح الكود الموجود والصق محتوى `worker.js` كاملا، ثم Deploy.
4. Settings > Variables and secrets > Add:
   - `ANTHROPIC_API_KEY` من نوع **Secret** (مفتاحك من console.anthropic.com)
   - `ALLOWED_ORIGINS` = `https://hadjikadiro1-glitch.github.io` (نص عادي)
   - `DAILY_LIMIT` = `30` (اختياري: عدد الطلبات لكل جهاز يوميا)
   - `GLOBAL_DAILY_LIMIT` = `2000` (اختياري: سقف الطلبات اليومي لكل المستخدمين)
5. (اختياري، يُنصح به) Storage & databases > KV > Create namespace `answer-rl`، ثم في الـWorker: Bindings > Add > KV namespace > Variable name `RL`.
6. انسخ عنوان الـWorker (`https://answer-ai.XXXX.workers.dev`) وضعه في التطبيق: الإعدادات > خادم الذكاء الاصطناعي.

## اختبار
افتح العنوان في المتصفح: يجب أن يظهر `{"ok":true,"service":"answer-ai"}`.

## ملاحظات
- النماذج الافتراضية: `claude-haiku-5-5` للسرعة والتكلفة، و`claude-sonnet-5-5` لنمط «حل خطوة بخطوة». غيّرها بالمتغيرين `FAST_MODEL` و`SMART_MODEL`.
- معرّف الجهاز يُنشأ في التطبيق ويمكن تزويره، فالحد اليومي حماية أولية فقط. قبل البيع للجمهور أضف تسجيل دخول واشتراكا (مثلا Firebase Auth أو Play Billing) وحدّا لكل حساب.
- ضع حدا للإنفاق في console.anthropic.com (Billing > Limits) كشبكة أمان.
