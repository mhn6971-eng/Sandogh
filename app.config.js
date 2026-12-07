/**
 * پیکربندی پویای Expo — baseUrl فقط هنگام انتشار زیرمسیر (مثل GitHub Pages)
 * با متغیر محیطی EXPO_BASE_URL (مثلاً /Sandogh) تنظیم می‌شود؛ در حالت توسعه خالی است.
 */
module.exports = ({ config }) => {
  const base = (process.env.EXPO_BASE_URL || '').replace(/\/+$/, '');
  return {
    ...config,
    experiments: {
      ...(config.experiments || {}),
      ...(base ? { baseUrl: base } : {}),
    },
  };
};
