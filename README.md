# winext-react

بازنویسی نمونهٔ «وینکست» با React + TypeScript + Tailwind (Vite).

- دو صفحهٔ فعال: خانه (`./`) و آرامش درونی (`?view=calm`). دکمه‌های بخش‌های دیگر برای حفظ طرح مرجع دیده می‌شوند و غیرفعال‌اند.
- منوی جابه‌جایی بین دو صفحه، اعلان‌ها، تایمر مدیتیشن، صدای باران و برنامهٔ تمرکز با ذخیره‌سازی در `localStorage`.
- خانه در همهٔ اندازه‌ها تک‌ستونه است. صفحهٔ آرامش درونی در نمایشگرهای عریض چیدمان دو ستونه دارد.

```bash
npm install
npm run dev
npm run build
npm run lint
```

تصاویر و آیکون‌ها در `public/assets` و فونت‌های Vazirmatn در `src/assets/fonts` هستند.
تصاویر و متن‌ها از پیش‌نمایش عمومی [aliibanisaeid/winext](https://github.com/aliibanisaeid/winext) گرفته شده‌اند؛ آن ریپو لایسنس ندارد،
پس برای استفادهٔ عمومی/تجاری اجازهٔ صاحب اثر لازم است. فونت Vazirmatn تحت OFL است (`public/assets/OFL-Vazirmatn.txt`).

نمونهٔ محلی تشخیص وضعیت بدن پس از اجرای Vite در مسیر /pose-lab.html در دسترس است. [گزارش تسک ۷ و روش آزمون](qa/motion/TASK07.md)
