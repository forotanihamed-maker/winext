import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:winext_mobile/account_api.dart';
import 'package:winext_mobile/main.dart';

class FakeApi extends AccountApi {
  String? savedName, savedDate;
  @override
  Future<Map<String, dynamic>> request(
    String path, {
    String method = 'GET',
    String? token,
    Map<String, dynamic>? data,
  }) async {
    if (path == '/auth/otp/request') {
      expect(data?['phone'], '+989990000001');
      return {'challengeId': 'test'};
    }
    if (path == '/auth/otp/verify') {
      if (data?['code'] != '123456') throw const AccountError('invalid_code');
      return {'token': 'test-session'};
    }
    expect(token, 'test-session');
    if (method == 'PATCH') {
      savedName = data?['displayName'];
      savedDate = data?['birthDate'];
    }
    return {'displayName': savedName, 'birthDate': savedDate};
  }
}

void main() {
  testWidgets('a local demo accepts Persian 1234 without requesting OTP or writing a session', (tester) async {
    const channel = MethodChannel('ir.winext/account');
    final calls = <MethodCall>[];
    final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(channel, (call) async { calls.add(call); return null; });
    addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
    await tester.pumpWidget(MaterialApp(home: AccountHome(accountApi: FakeApi())));
    await tester.pumpAndSettle();
    final demo = find.text('ورود آزمایشی با کد ۱۲۳۴');
    await tester.ensureVisible(demo); await tester.tap(demo); await tester.pumpAndSettle();
    final modal = find.byType(AlertDialog);
    final input = find.descendant(of: modal, matching:find.byType(TextField));
    await tester.enterText(input,'۱۲۳۵'); await tester.tap(find.text('ورود')); await tester.pumpAndSettle();
    expect(find.text('کد آزمایشی درست نیست.'),findsOneWidget);
    await tester.enterText(input,'۱۲۳۴'); await tester.tap(find.text('ورود')); await tester.pumpAndSettle();
    expect(find.text('حساب آزمایشی'),findsOneWidget);
    expect(calls.map((c)=>c.method),['readSession','openProgress']);
    expect(calls.last.arguments,'demoHome');
  });
  testWidgets('OTP, profile, sample challenge and restored session', (
    tester,
  ) async {
    final api = FakeApi();
    String? token;
    var practiceOpened = false;
    var sportEntries = 0;
    var progressEntries = 0;
    Object? progressEntry;
    var sampleAccountEntries = 0;
    final helpSections = <String>[];
    const channel = MethodChannel('ir.winext/account');
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
          switch (call.method) {
            case 'openHelp': helpSections.add(call.arguments as String); return null;
            case 'openSampleAccount': sampleAccountEntries++; return null;
            case 'openSport': sportEntries++; return null;
            case 'openProgress': progressEntries++; progressEntry = call.arguments; return null;
            case 'openPractice':
              practiceOpened = true;
              return null;
            case 'readSession':
              return token;
            case 'writeSession':
              token = call.arguments as String;
              return null;
            case 'isoBirthDate':
              return call.arguments == '1380/1/1' ? '2001-03-21' : null;
            case 'persianDate':
              return '1380/01/01';
          }
          throw StateError(call.method);
        });
    Widget app() => MaterialApp(home: AccountHome(accountApi: api));
    Future<void> tap(String s) async {
      await tester.ensureVisible(find.text(s).last);
      await tester.tap(find.text(s).last);
      await tester.pumpAndSettle();
    }

    await tester.pumpWidget(app());
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('منوی پروفایل'));
    await tester.pumpAndSettle();
    expect(sampleAccountEntries, 1);
    await tap('ورزش بدون ورود');
    expect(sportEntries, 1);
    await tap('پیشرفت بدون ورود');
    expect(progressEntries, 1);
    await tap('آموزش برنامه');
    await tap('درباره ما و قوانین');
    expect(helpSections, ['tutorial', 'about']);
    await tester.enterText(find.byType(TextField), '۰۹۹۹۰۰۰۰۰۰۱');
    await tap('ارسال کد تأیید');
    await tester.enterText(find.byType(TextField), '000000');
    await tap('تأیید و ادامه');
    expect(find.textContaining('کد اشتباه'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '۱۲۳۴۵۶');
    await tap('تأیید و ادامه');
    await tester.enterText(find.byType(TextField).first, 'کاربر آزمون');
    await tester.enterText(find.byType(TextField).last, '۱۵۰۰');
    await tester.ensureVisible(find.byType(DropdownButton<int>).first);
    await tester.tap(find.byType(DropdownButton<int>).first);
    await tester.pumpAndSettle();
    await tap('فروردین');
    await tester.tap(find.byType(DropdownButton<int>).last);
    await tester.pumpAndSettle();
    await tap('1');
    await tap('تکمیل و شروع');
    expect(find.textContaining('تا امروز'), findsOneWidget);
    await tester.enterText(find.byType(TextField).last, '۱۳۸۰');
    await tap('تکمیل و شروع');
    expect(api.savedDate, '2001-03-21');
    await tap('دویدن و یویوتست');
    expect(sportEntries, 2);
    await tap('آموزش برنامه');
    expect(helpSections.last, 'tutorial');
    await tap('تمرین با دوربین');
    expect(practiceOpened, isTrue);
    await tap('مشاهدهٔ چالش نمونه');
    expect(progressEntry, 'morning');
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(app());
    await tester.pumpAndSettle();
    expect(find.text('سلام، کاربر آزمون'), findsOneWidget);
  });
}
