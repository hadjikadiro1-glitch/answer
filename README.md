# answer

## 1) تحويله لتطبيق أندرويد
المتطلبات (مرة وحدة): Node.js LTS و Android Studio.

داخل هذا الدوسي، افتح Terminal:

```
npm install @capacitor/core @capacitor/android
npm install -D @capacitor/cli @capacitor/assets
npx cap add android
npx capacitor-assets generate --android
npx cap sync android
npx cap open android
```

في Android Studio: استنى Gradle Sync، ثم Run على هاتفك (USB debugging مفعّل)، أو Build > Build APK(s).
بعد أي تعديل في `www/`: شغّل `npx cap sync android`.

## 2) لوحة المراقبة مع ESP32
1. افتح `firmware/answer_esp32/answer_esp32.ino` في Arduino IDE.
2. ثبّت المكتبات: OneWire, DallasTemperature, Adafruit MPU6050.
3. اكتب اسم وكلمة سر الواي فاي، واختر `PROFILE_FARM` (1 فلاحة، 0 صيانة).
4. ارفعه على الـ ESP32 وافتح Serial Monitor (115200): يطبع العنوان، مثلا `http://192.168.1.23`.
5. في التطبيق: المراقبة > مصدر البيانات "مباشر (ESP32)" > اكتب العنوان > ابدأ.

مهم:
- الهاتف والـ ESP32 لازم يكونوا على نفس شبكة الواي فاي.
- الوضع المباشر يخدم في تطبيق أندرويد (الإعداد `cleartext` في capacitor.config.json). نسخة الويب على https ما تقدرش تقرأ من عنوان http محلي، لأن المتصفح يمنع هذا.
- معايرة الرطوبة: غيّر `SOIL_DRY` و `SOIL_WET` بقراءتي الحساس في الهواء وفي الماء.
- الاهتزاز: سجّل القيمة على آلة سليمة، وخلي حد الإنذار حوالي ضعفها. القيمة مؤشر تقريبي، مش قياس معياري (mm/s).

## 3) نسخة الويب
دوسي `www/` موقع جاهز: ارفعه على Netlify أو Cloudflare Pages أو GitHub Pages.

## ملاحظات
- appId: dz.kadiro.answer. غيّره قبل النشر إذا تحب، ولا تغيّره بعد النشر.
- النشر على Google Play يحتاج حساب مطوّر برسوم لمرة وحدة، وغالبا بطاقة دفع دولية.
- الترجمات في `www/index.html` داخل الكائن `T`: كل سطر مفتاح بعشر قيم بنفس الترتيب.
