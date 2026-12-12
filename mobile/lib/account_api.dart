import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';

class AccountError implements Exception {
  final String code;
  const AccountError(this.code);
  @override
  String toString() => switch (code) {
    'duel_creation_not_allowed' => 'ساخت دوئل در دورهٔ آزمایشی یا با اشتراک ویژه در دسترس است.',
    'duel_quota_reached' => 'سهمیهٔ دوئل امروز شما تمام شده است.',
    'opponent_duel_quota_reached' => 'سهمیهٔ دوئل امروز حریف تمام شده است.',
    'duel_full' => 'جایگاه حریف پر شده است.',
    'duel_not_found' || 'room_closed' => 'این دعوت در دسترس نیست.',
    'time_passed' => 'ساعت انتخابی گذشته است.',
    'invalid_rules' => 'تنظیمات دوئل معتبر نیست.',
    'invalid_phone' => 'شمارهٔ موبایل معتبر وارد کنید.',
    'invalid_code' ||
    'invalid_verification' => 'کد اشتباه است یا مهلت آن گذشته است.',
    'rate_limited' => 'کمی صبر کنید و دوباره امتحان کنید.',
    'sms_unavailable' => 'ارسال پیامک فعلاً در دسترس نیست.',
    'invalid_birth_date' => 'تاریخ تولد شمسی معتبر تا امروز وارد کنید.',
    'unauthenticated' => 'برای ادامه دوباره وارد شوید.',
    _ => 'ارتباط با سرویس حساب برقرار نشد. دوباره امتحان کنید.',
  };
}

class AccountApi {
  static const origin = String.fromEnvironment(
    'WINEXT_API_URL',
    defaultValue: kDebugMode ? 'http://127.0.0.1:3001' : '',
  );
  Uri endpoint(String path) {
    final uri = Uri.tryParse('$origin$path');
    if (uri == null ||
        uri.host.isEmpty ||
        (uri.scheme != 'https' &&
            !(kDebugMode &&
                uri.scheme == 'http' &&
                ['127.0.0.1', '10.0.2.2', 'localhost'].contains(uri.host)))) {
      throw const AccountError('configuration');
    }
    return uri;
  }

  Future<Map<String, dynamic>> request(
    String path, {
    String method = 'GET',
    String? token,
    Map<String, dynamic>? data,
  }) async {
    final uri = endpoint(path);
    final client = HttpClient()
      ..connectionTimeout = const Duration(seconds: 10);
    try {
      return await (() async {
        final req = await client.openUrl(method, uri);
        req.followRedirects = false;
        if (token != null) req.headers.set('Authorization', 'Bearer $token');
        if (data != null) {
          req.headers.contentType = ContentType.json;
          req.add(utf8.encode(jsonEncode(data)));
        }
        final response = await req.close();
        final value = jsonDecode(
          await response.transform(utf8.decoder).join(),
        ) as Map<String, dynamic>;
        if (response.statusCode < 200 || response.statusCode >= 300) {
          throw AccountError(value['error'] as String? ?? 'server');
        }
        return value;
      })().timeout(const Duration(seconds: 12));
    } on AccountError {
      rethrow;
    } catch (_) {
      throw const AccountError('network');
    } finally {
      client.close(force: true);
    }
  }
}

String asciiDigits(String value) => value.replaceAllMapped(
  RegExp('[۰-۹٠-٩]'),
  (match) => (match[0]!.codeUnitAt(0) % 16).toString(),
);
