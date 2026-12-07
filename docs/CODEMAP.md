# دليل قراءة الكود

## الصورة العامة

المشروع تطبيق واحد بموديولات حسب الميزة. الباك إند والـAI مكتوبين بـNode.js وTypeScript، والواجهة React. الـAI هنا بينسّق خطوات LangGraph وبيستدعي الموديلات من خلال API؛ مش بيشغّل أوزان موديل محليًا.

```text
apps/api/src/modules/    كل ميزة في السيرفر: module + router + service + repository
apps/web/src/app/        تشغيل الواجهة، التنقل، اختيار البيزنس والجلسة
apps/web/src/features/   كل ميزة بشاشاتها وAPI client الخاص بيها
apps/web/src/shared/     UI وHTTP والجلسة والأنواع المشتركة بين ميزات الواجهة
packages/shared/src/    عقد البيانات بين السيرفر والواجهة، مقسّم حسب المجال
```

## اقرأ الباك إند بالترتيب ده

1. [main.ts](../apps/api/src/main.ts): يبدأ الـHTTP server؛ الملف صغير ومخصص للتشغيل والإغلاق.
2. [bootstrap/runtime.ts](../apps/api/src/bootstrap/runtime.ts): يركّب قاعدة البيانات والموديلات والطابور وباقي الخدمات من إعدادات البيئة.
3. [app.ts](../apps/api/src/app.ts)، ثم [modules/register.ts](../apps/api/src/modules/register.ts): يركّب الموديولات والـauthentication ومعالجة الأخطاء.
4. [posts.module.ts](../apps/api/src/modules/posts/posts.module.ts): مثال صغير لتوصيل repository ثم service ثم router.
5. [posts.router.ts](../apps/api/src/modules/posts/posts.router.ts): مسارات الطلبات والتحقق من المدخلات وتحويل النتيجة لرد HTTP.
6. [posts.service.ts](../apps/api/src/modules/posts/posts.service.ts): قواعد المنتج، الملكية، الموافقة وإعادة التوليد.
7. [posts.repository.ts](../apps/api/src/modules/posts/posts.repository.ts): طرق الداتا المسموح للموديول يستخدمها.
8. [ai/handler.ts](../apps/api/src/modules/posts/ai/handler.ts)، ثم [ai/generation/graph.ts](../apps/api/src/modules/posts/ai/generation/graph.ts): حفظ تقدم المحاولة، تشغيل الـagents والجولات الثلاث.

## الموديول مسؤول عن إيه؟

| الملف | دوره |
| --- | --- |
| `*.module.ts` | تركيب اعتماديات الميزة؛ مش مكان قواعد المنتج |
| `*.router.ts` | استقبال HTTP، قراءة params/body، validation، وإرسال الرد |
| `*.service.ts` | تنفيذ العملية وقواعد المنتج والتحقق من ملكية الموارد؛ شغّال من غير Express |
| `*.repository.ts` | عرض طرق الداتا اللي محتاجها الموديول فقط |
| `ai/` | خطوات الـagents والـorchestration الخاصة بالميزة |

تنفيذ SQL واتصال قاعدة البيانات في `storage/postgres`، وتنفيذ الذاكرة في `storage/memory-store.ts`. الموديولات بتاخد repository محدود بدل ما تاخد كل طرق التخزين. الاتصال والداتا الفعلية مش بيتكرروا لكل موديول.

الموديولات الأساسية: `auth`، `business`، `planning`، `posts`، `media`، `publishing`، `learning`، `usage`. `evaluation` أداة تحليل مستقلة للـpilot، وبالتالي مش محتاجة router طالما ملهاش endpoint.

## اقرأ الفرونت بالترتيب ده

1. [main.tsx](../apps/web/src/main.tsx): تحميل React والخطوط والستايل.
2. [app/App.tsx](../apps/web/src/app/App.tsx): تركيب تجربة المستخدم؛ الملف مش شايل تفاصيل كل صفحة.
3. [app/model/use-workspace.ts](../apps/web/src/app/model/use-workspace.ts): الجلسة واختيار البيزنس والتنقل، مع تجاهل ردود الحساب القديم بعد الخروج.
4. [app/AppShell.tsx](../apps/web/src/app/AppShell.tsx): السايدبار والهيدر وشكل التطبيق.
5. [app/WorkspaceRouter.tsx](../apps/web/src/app/WorkspaceRouter.tsx): اختيار الشاشة المناسبة لحالة التنقل الحالية.
6. [features/posts/Studio.tsx](../apps/web/src/features/posts/Studio.tsx)، ثم [posts.api.ts](../apps/web/src/features/posts/posts.api.ts): مثال ميزة كاملة وطلباتها.

داخل كل feature هتلاقي الشاشات والمكونات الخاصة بيها، و`<feature>.api.ts` لطلباتها. `index.ts` هو مدخل المكونات العامة للميزة. التواصل مع ميزة تانية يكون من مدخلها العام أو API client المعلن؛ الملفات الداخلية مش مفروض تتستورد عشوائيًا.

`shared/i18n` فيه الترجمة العربية و`t()` ومفتاح اللغة (English/العربية) اللي بيحفظ الاختيار ويضبط `dir` على `rtl`؛ الإنجليزي هو المفتاح، فأي نص لسه ماترجمش يظهر إنجليزي بدل ما يبان مفتاح.
`shared/api/http.ts` مسؤول عن fetch والأخطاء وإرفاق التوكن. `shared/auth/session.ts` مسؤول عن تخزين الجلسة. `shared/ui` فيه المكونات العامة، و`shared/styles` فيه الستايل. `app/model/use-business-data.ts` بيجمع داتا مساحة العمل ويعمل polling؛ الميزات ما تستوردش كود `app`.

## عايز تغيّر إيه؟

| التغيير | المكان |
| --- | --- |
| قواعد إنشاء/اعتماد/رفض البوست | `modules/posts/posts.service.ts` |
| عنوان endpoint أو validation | Router الموديول المناسب |
| خطوات التوليد والفحص الثقافي | `modules/posts/ai/generation/graph.ts` |
| مصادر الأدلة أو مقاييس الجمهور | `modules/posts/ai/generation/evidence.ts` و`diagnostics.ts` |
| الإنترفيو | `modules/business/ai/interview.ts` |
| الخطة والكالندر | `modules/planning` و`apps/web/src/features/planning` |
| شكل مراجعة البوست وتاريخ المحاولات | `apps/web/src/features/posts/Review.tsx` و`GenerationHistory.tsx` |
| ربط موديل أو خدمة خارجية | `apps/api/src/providers` ثم تركيبها في `bootstrap/runtime.ts` |
| تعريف البيانات بين الباك والفرونت | الملف المناسب في `packages/shared/src` |
| تغيير التخزين | repository الموديول، ثم عقود وتنفيذ `storage` |
| إضافة جدول أو عمود | migration SQL جديدة؛ ماتغيّرش migration اتطبقت |
| ترجمة نص في الواجهة | `apps/web/src/shared/i18n/ar.ts` مع `t()` حوالين النص |

## تشغيل الـAI مع السيرفر أو لوحده

الوضع الافتراضي `embedded`: السيرفر ومهام الـAI في نفس العملية، وده مناسب للتطوير الحالي.

للفصل: اضبط `API_WORKER_MODE=external` مع `DATABASE_URL` و`REDIS_URL`، شغّل `npm run dev:api`، وفي terminal تانية `npm run dev:worker`. الاتنين لازم يستخدموا نفس الداتا ونفس الطابور. فيه قفل عند تطبيق migrations عشان بداية العمليتين مع بعض ما تعملش تعارض.

## السورس وملفات البناء

إحنا بنعدّل `.ts` و`.tsx` داخل `src`. ملفات `.js` و`.d.ts` و`.js.map` داخل `dist` مولّدة. كتابة `.js` في imports السيرفر مقصودة لتشغيل Node ESM بعد البناء؛ TypeScript بيحلّها للسورس المقابل.

`npm run typecheck` بيفحص من غير كتابة ملفات. `npm run build` بيبني نسخة التشغيل. `npm run check` بيشغّل قواعد تنظيم الموديولات وفحص الأنواع والـlint والاختبارات. `npm run clean` بينضّف مخرجات البناء المعروفة فقط، وبيحافظ على السورس و`.env`.
