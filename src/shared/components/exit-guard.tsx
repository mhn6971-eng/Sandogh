/**
 * نگهبان خروج (وب/PWA):
 * دکمهٔ بازگشت گوشی وقتی به صفحهٔ اول می‌رسد، به‌جای بستن بی‌صدای برنامه،
 * گفت‌وگوی تم‌دار «آیا می‌خواهید از برنامه خارج شوید؟» را نشان می‌دهد.
 */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { router } from 'expo-router';

import { closeDialog, isDialogOpen } from '@/shared/components/dialog-host';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';

const BASE = '/Sandogh';

/** مسیر بدون base — مثلاً '/Sandogh/home' → '/home' */
function routeOf(pathname: string): string {
  const p = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname;
  return p === '' || p === '/' ? '/' : p;
}

export function ExitGuard() {
  const currentRef = useRef<string>(typeof location !== 'undefined' ? location.pathname : '/');
  const pressCountRef = useRef(0);
  const lastPressRef = useRef(0);

  useEffect(() => {
    if (Platform.OS !== 'web') return;

    // ثبت هر جابه‌جایی مسیر (push/replace) تا «مسیر قبل از بازگشت» را بدانیم
    const origPush = history.pushState.bind(history);
    const origReplace = history.replaceState.bind(history);
    history.pushState = (...args: Parameters<typeof history.pushState>) => {
      origPush(...args);
      currentRef.current = location.pathname;
    };
    history.replaceState = (...args: Parameters<typeof history.replaceState>) => {
      origReplace(...args);
      currentRef.current = location.pathname;
    };

    // دو لایه محافظت؛ با هر بازگشتِ تا کف، دوباره شارژ می‌شود
    history.pushState({ sandoghGuard: true }, '');
    history.pushState({ sandoghGuard: true }, '');

    const onPopState = (e: PopStateEvent) => {
      const from = currentRef.current;
      const to = location.pathname;
      currentRef.current = to;

      // اگر گفت‌وگویی باز است، دکمهٔ بازگشت اول «گفت‌وگو» را می‌بندد — نه برنامه را
      if (isDialogOpen()) {
        closeDialog();
        history.pushState({ sandoghGuard: true }, '', from || to);
        currentRef.current = from || to;
        return;
      }

      const fromRoute = routeOf(from);
      const toRoute = routeOf(to);
      const floorReached = !!e.state?.sandoghGuard || toRoute === '/';

      if (!floorReached) return; // بازگشت عادی بین صفحات — بدون مزاحمت

      // بازگشتی که می‌خواست برنامه را ببندد ← محافظت + شمارش «پشت‌سرهم»
      history.pushState({ sandoghGuard: true }, '', from || to);
      currentRef.current = from || to;
      if (from && fromRoute !== toRoute && fromRoute !== '/') {
        router.replace(fromRoute as never); // در همان صفحه بماند
      }

      // فقط با ۳ بار بازگشت پشت‌سرهم (کمتر از ۲٫۵ ثانیه فاصله) سؤال خروج می‌آید
      const now = Date.now();
      pressCountRef.current = now - lastPressRef.current < 2500 ? pressCountRef.current + 1 : 1;
      lastPressRef.current = now;
      if (pressCountRef.current < 3) return;
      pressCountRef.current = 0;

      confirmDialog(
        'خروج از برنامه',
        'آیا می‌خواهید از برنامه خارج شوید؟',
        () => {
          window.close();
          setTimeout(() => {
            if (!window.closed) {
              alertDialog('خروج از برنامه', 'اگر برنامه بسته نشد، کلید هوم گوشی را بزنید.');
            }
          }, 450);
        },
        { confirmLabel: 'خروج', destructive: true },
      );
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      history.pushState = origPush;
      history.replaceState = origReplace;
    };
  }, []);

  return null;
}
