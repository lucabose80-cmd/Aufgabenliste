package de.lucabose.aufgabenliste;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class CoverCacheManager {
    private static final String CACHE_DIR_NAME = "cover_cache";
    private static final int MAX_CACHE_DIMENSION = 420;
    private static final int MAX_DOWNLOAD_BYTES = 5 * 1024 * 1024;
    private static final ExecutorService EXECUTOR = Executors.newFixedThreadPool(2);
    private static final ConcurrentHashMap<String, List<Runnable>> IN_FLIGHT = new ConcurrentHashMap<>();

    private static File getCacheDir(Context ctx) {
        File dir = new File(ctx.getApplicationContext().getFilesDir(), CACHE_DIR_NAME);
        if (!dir.exists()) {
            dir.mkdirs();
        }
        return dir;
    }

    private static String sha256Hex(String input) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(hash.length * 2);
            for (byte b : hash) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString(input.hashCode());
        }
    }

    public static File getCacheFileForUrl(Context ctx, String url) {
        return new File(getCacheDir(ctx), sha256Hex(url) + ".jpg");
    }

    public static String getCachedFilePath(Context ctx, String url) {
        if (url == null || url.trim().isEmpty()) return null;
        File file = getCacheFileForUrl(ctx, url.trim());
        if (file.exists() && file.length() > 0) {
            return file.getAbsolutePath();
        }
        return null;
    }

    public static void ensureCachedAsync(Context ctx, String url, Runnable onCached) {
        if (ctx == null || url == null) return;
        final String cleanUrl = url.trim();
        if (!cleanUrl.startsWith("http://") && !cleanUrl.startsWith("https://")) return;

        final Context appCtx = ctx.getApplicationContext();
        final File targetFile = getCacheFileForUrl(appCtx, cleanUrl);
        if (targetFile.exists() && targetFile.length() > 0) {
            if (onCached != null) {
                onCached.run();
            }
            return;
        }

        synchronized (IN_FLIGHT) {
            List<Runnable> callbacks = IN_FLIGHT.get(cleanUrl);
            if (callbacks != null) {
                if (onCached != null) {
                    callbacks.add(onCached);
                }
                return;
            }
            List<Runnable> initialCallbacks = new ArrayList<>();
            if (onCached != null) {
                initialCallbacks.add(onCached);
            }
            IN_FLIGHT.put(cleanUrl, initialCallbacks);
        }

        EXECUTOR.execute(() -> {
            boolean success = false;
            try {
                success = downloadAndSaveBitmap(cleanUrl, targetFile);
            } catch (Exception ignored) {
                success = false;
            }

            List<Runnable> pendingCallbacks;
            synchronized (IN_FLIGHT) {
                pendingCallbacks = IN_FLIGHT.remove(cleanUrl);
            }

            if (success && pendingCallbacks != null) {
                for (Runnable cb : pendingCallbacks) {
                    try {
                        cb.run();
                    } catch (Exception ignored) {}
                }
            }
        });
    }

    public static void cacheUrlsAsync(Context ctx, List<String> urls) {
        if (ctx == null || urls == null || urls.isEmpty()) return;
        final Context appCtx = ctx.getApplicationContext();
        for (String url : urls) {
            if (url != null && !url.trim().isEmpty()) {
                if (getCachedFilePath(appCtx, url) == null) {
                    ensureCachedAsync(appCtx, url, null);
                }
            }
        }
    }

    private static boolean downloadAndSaveBitmap(String urlString, File targetFile) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlString);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(7000);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("User-Agent", "AufgabenlisteAndroid/1.0");
            conn.connect();

            int status = conn.getResponseCode();
            if (status < 200 || status >= 400) {
                return false;
            }

            byte[] bytes;
            try (InputStream in = conn.getInputStream();
                 ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int total = 0;
                int read;
                while ((read = in.read(buffer)) != -1) {
                    total += read;
                    if (total > MAX_DOWNLOAD_BYTES) {
                        return false;
                    }
                    out.write(buffer, 0, read);
                }
                bytes = out.toByteArray();
            }

            if (bytes.length == 0) return false;

            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return false;

            int inSampleSize = 1;
            while ((bounds.outWidth / inSampleSize) > MAX_CACHE_DIMENSION * 2
                    || (bounds.outHeight / inSampleSize) > MAX_CACHE_DIMENSION * 2) {
                inSampleSize *= 2;
            }

            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = inSampleSize;
            Bitmap decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
            if (decoded == null) return false;

            Bitmap toSave = decoded;
            int w = decoded.getWidth();
            int h = decoded.getHeight();
            int longest = Math.max(w, h);
            if (longest > MAX_CACHE_DIMENSION) {
                float scale = (float) MAX_CACHE_DIMENSION / (float) longest;
                int scaledW = Math.max(1, Math.round(w * scale));
                int scaledH = Math.max(1, Math.round(h * scale));
                toSave = Bitmap.createScaledBitmap(decoded, scaledW, scaledH, true);
                if (toSave != decoded) {
                    decoded.recycle();
                }
            }

            File tmpFile = new File(targetFile.getParentFile(), targetFile.getName() + ".tmp");
            try (FileOutputStream fos = new FileOutputStream(tmpFile)) {
                if (!toSave.compress(Bitmap.CompressFormat.JPEG, 86, fos)) {
                    toSave.recycle();
                    tmpFile.delete();
                    return false;
                }
                fos.flush();
            }
            toSave.recycle();

            if (targetFile.exists()) {
                targetFile.delete();
            }
            return tmpFile.renameTo(targetFile);
        } catch (Exception e) {
            return false;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    public static Bitmap loadWidgetCoverBitmap(Context ctx, String url, int targetWidth, int targetHeight, float cornerRadiusPx) {
        String path = getCachedFilePath(ctx, url);
        if (path == null) return null;

        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(path, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;

            int inSampleSize = 1;
            while ((bounds.outWidth / (inSampleSize * 2)) >= targetWidth
                    && (bounds.outHeight / (inSampleSize * 2)) >= targetHeight) {
                inSampleSize *= 2;
            }

            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = inSampleSize;
            Bitmap decoded = BitmapFactory.decodeFile(path, opts);
            if (decoded == null) return null;

            Bitmap output = Bitmap.createBitmap(targetWidth, targetHeight, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(output);

            float srcW = decoded.getWidth();
            float srcH = decoded.getHeight();
            float scale = Math.max(targetWidth / srcW, targetHeight / srcH);
            float dx = (targetWidth - srcW * scale) * 0.5f;
            float dy = (targetHeight - srcH * scale) * 0.25f;

            Matrix matrix = new Matrix();
            matrix.setScale(scale, scale);
            matrix.postTranslate(dx, dy);

            BitmapShader shader = new BitmapShader(decoded, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
            shader.setLocalMatrix(matrix);

            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
            paint.setShader(shader);

            RectF rect = new RectF(0f, 0f, targetWidth, targetHeight);
            canvas.drawRoundRect(rect, cornerRadiusPx, cornerRadiusPx, paint);

            decoded.recycle();
            return output;
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Renders a miniature hardcover book cover with asymmetric rounded corners
     * (sharp spine left, softly rounded fore-edge right), realistic spine crease
     * shadow/highlight, and a subtle warm border so real covers look cohesive on
     * a Dark Espresso shelf ledge.
     */
    public static Bitmap loadShelfBookBitmap(Context ctx, String url, int targetWidth, int targetHeight) {
        String path = getCachedFilePath(ctx, url);
        if (path == null) return null;

        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(path, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;

            int inSampleSize = 1;
            while ((bounds.outWidth / (inSampleSize * 2)) >= targetWidth
                    && (bounds.outHeight / (inSampleSize * 2)) >= targetHeight) {
                inSampleSize *= 2;
            }

            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = inSampleSize;
            Bitmap decoded = BitmapFactory.decodeFile(path, opts);
            if (decoded == null) return null;

            Bitmap output = Bitmap.createBitmap(targetWidth, targetHeight, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(output);

            float spineRadius = Math.max(2f, targetWidth * 0.025f);
            float edgeRadius = Math.max(5f, targetWidth * 0.075f);
            float[] radii = new float[]{
                spineRadius, spineRadius,
                edgeRadius, edgeRadius,
                edgeRadius, edgeRadius,
                spineRadius, spineRadius
            };

            Path clipPath = new Path();
            RectF rect = new RectF(1f, 1f, targetWidth - 1f, targetHeight - 1f);
            clipPath.addRoundRect(rect, radii, Path.Direction.CW);

            canvas.save();
            canvas.clipPath(clipPath);

            float srcW = decoded.getWidth();
            float srcH = decoded.getHeight();
            float scale = Math.max(targetWidth / srcW, targetHeight / srcH);
            float dx = (targetWidth - srcW * scale) * 0.5f;
            float dy = (targetHeight - srcH * scale) * 0.25f;

            Matrix matrix = new Matrix();
            matrix.setScale(scale, scale);
            matrix.postTranslate(dx, dy);

            Paint imgPaint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
            canvas.drawBitmap(decoded, matrix, imgPaint);

            // Spine shadow + subtle hinge highlight on left edge (~9% width)
            float spineW = Math.max(6f, targetWidth * 0.095f);
            LinearGradient spineGrad = new LinearGradient(
                0f, 0f, spineW, 0f,
                new int[]{0x88000000, 0x33000000, 0x26FFFFFF, 0x00000000},
                new float[]{0f, 0.45f, 0.65f, 1f},
                Shader.TileMode.CLAMP
            );
            Paint spinePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            spinePaint.setShader(spineGrad);
            canvas.drawRect(0f, 0f, spineW, targetHeight, spinePaint);

            // Slight bottom grounding shadow where the book meets the shelf ledge
            float footH = Math.max(6f, targetHeight * 0.06f);
            LinearGradient footGrad = new LinearGradient(
                0f, targetHeight - footH, 0f, targetHeight,
                0x00000000, 0x55000000,
                Shader.TileMode.CLAMP
            );
            Paint footPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            footPaint.setShader(footGrad);
            canvas.drawRect(0f, targetHeight - footH, targetWidth, targetHeight, footPaint);

            canvas.restore();

            // Subtle dark warm hardcover outline so bright/white covers stay crisp
            Paint borderPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            borderPaint.setStyle(Paint.Style.STROKE);
            borderPaint.setStrokeWidth(Math.max(1.5f, targetWidth * 0.015f));
            borderPaint.setColor(0xFF504339);
            canvas.drawPath(clipPath, borderPaint);

            decoded.recycle();
            return output;
        } catch (Exception e) {
            return null;
        }
    }
}
