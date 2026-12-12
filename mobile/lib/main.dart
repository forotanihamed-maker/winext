import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import 'account_api.dart';
import 'duels.dart';
import 'login_panel.dart';
import 'glass_controls.dart';

void main() => runApp(const WinextApp());

class WinextApp extends StatelessWidget {
  const WinextApp({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'وینکست',
    debugShowCheckedModeBanner: false,
    locale: const Locale('fa'),
    supportedLocales: const [Locale('fa')],
    localizationsDelegates: GlobalMaterialLocalizations.delegates,
    theme: ThemeData(
      colorScheme: ColorScheme.fromSeed(
        seedColor: const Color(0xffdafa69),
        brightness: Brightness.dark,
      ),
      useMaterial3: true,
      filledButtonTheme: FilledButtonThemeData(style: winextGlassButton(primary: true)),
      outlinedButtonTheme: OutlinedButtonThemeData(style: winextGlassButton()),
      iconButtonTheme: const IconButtonThemeData(
        style: ButtonStyle(iconSize: WidgetStatePropertyAll(28)),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: const Color(0xff040817),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(9)),
      ),
    ),
    home: const AccountHome(),
  );
}

enum Screen { loading, phone, code, profile, home }

class AccountHome extends StatefulWidget {
  final AccountApi? accountApi;
  const AccountHome({super.key, this.accountApi});
  @override
  State<AccountHome> createState() => _AccountHomeState();
}

class _AccountHomeState extends State<AccountHome> {
  static const platform = MethodChannel('ir.winext/account');
  late final api = widget.accountApi ?? AccountApi();
  final phone = TextEditingController(), code = TextEditingController();
  final name = TextEditingController(), birth = TextEditingController();
  Screen screen = Screen.loading;
  String? token, challengeId, error;
  Map<String, String>? pendingProgressAction;
  bool busy = false, editing = false, photoChanged = false;
  String photo = '', savedName = '';
  DateTime? resendAt;
  String get national =>
      asciiDigits(phone.text.trim())
          .replaceAll(RegExp(r'[ -]'), '')
          .replaceFirst(RegExp(r'^(?:\+98|0098|0)(?=9)'), '');
  Future<void> openProgress() async {
    final query = await platform.invokeMethod<String>('openProgress');
    if (!mounted || query == null) return;
    pendingProgressAction = Uri.splitQueryString(query);
    if (token == null) {
      screen = Screen.phone;
      error = 'برای ادامه وارد حساب شوید.';
    } else {
      await openPendingProgressAction();
    }
  }

  Future<void> openPendingProgressAction() async {
    final options = pendingProgressAction;
    final session = token;
    if (!mounted || options == null || session == null) return;
    pendingProgressAction = null;
    final member = options['coachMember'];
    if (member != null) {
      if (!validId.hasMatch(member)) return;
      final result = await api.request('/coach/users/$member', token: session);
      if (!mounted) return;
      await showDialog<void>(context: context, builder: (ctx) => AlertDialog(
        title: const Text('عضو زیر نظر مربی'),
        content: Text(result['displayName'] as String? ?? member),
        actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('بستن'))],
      ));
      return;
    }
    await Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => DuelLobby(api: api, token: session, initialOptions: options),
    ));
  }

  Future<void> requestOtp() async {
    if (!RegExp(r'^9[0-9]{9}$').hasMatch(national))
      throw const AccountError('invalid_phone');
    final answer = await api.request(
      '/auth/otp/request',
      method: 'POST',
      data: {'phone': '+98' + national},
    );
    challengeId = answer['challengeId'] as String;
    code.clear();
    resendAt = DateTime.now().add(const Duration(seconds: 60));
    screen = Screen.code;
  }

  Future<void> choosePhoto() async {
    final selected = await platform.invokeMethod<String>('pickAvatar');
    if (selected != null) {
      photo = selected;
      photoChanged = true;
    }
  }

  @override
  void initState() {
    super.initState();
    run(restore);
  }

  @override
  void dispose() {
    for (final c in [phone, code, name, birth]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> openHelp(String section) async {
    try {
      await platform.invokeMethod<void>('openHelp', section);
    } on PlatformException {
      if (mounted) setState(() => error = 'باز کردن راهنما ممکن نشد. دوباره امتحان کنید.');
    }
  }

  Future<void> run(Future<void> Function() task) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await task();
    } catch (e) {
      if (!mounted) return;
      if (e is AccountError && e.code == 'unauthenticated') {
        await platform.invokeMethod<void>('clearSession');
        token = null;
        screen = Screen.phone;
      }
      error = e is AccountError
          ? e.toString()
          : 'عملیات کامل نشد. دوباره امتحان کنید.';
    } finally {
      if (mounted)
        setState(() {
          busy = false;
        });
    }
  }

  Future<void> restore() async {
    token = await platform.invokeMethod<String>('readSession');
    if (token == null) {
      screen = Screen.phone;
      return;
    }
    final profile = await api.request('/me', token: token);
    final iso = profile['birthDate'] as String?;
    final local = iso == null
        ? ''
        : await platform.invokeMethod<String>('persianDate', iso);
    if (!mounted) return;
    savedName = profile['displayName'] as String? ?? '';
    name.text = savedName;
    birth.text = local ?? '';
    photo = profile['avatarJpeg'] as String? ?? '';
    photoChanged = false;
    screen = name.text.isEmpty || birth.text.isEmpty
        ? Screen.profile
        : Screen.home;
  }

  Future<void> submit() async {
    switch (screen) {
      case Screen.phone:
        await requestOtp();
      case Screen.code:
        final answer = await api.request(
          '/auth/otp/verify',
          method: 'POST',
          data: {
            'code': asciiDigits(code.text.trim()),
            'challengeId': challengeId,
          },
        );
        await platform.invokeMethod<void>('writeSession', answer['token']);
        screen = Screen.loading;
        await restore();
      case Screen.profile:
        final date = await platform.invokeMethod<String>(
          'isoBirthDate',
          asciiDigits(birth.text.trim()),
        );
        if (date == null) throw const AccountError('invalid_birth_date');
        if (name.text.trim().isEmpty) {
          error = 'نام نمایشی را بنویسید.';
          return;
        }
        await api.request(
          '/me',
          method: 'PATCH',
          token: token,
          data: {
            'displayName': name.text.trim(),
            'birthDate': date,
            if (photoChanged) 'avatarJpeg': photo,
          },
        );
        savedName = name.text.trim();
        name.text = savedName;
        editing = false;
        screen = Screen.home;
      case Screen.loading:
        await restore();
      case Screen.home:
        return;
    }
    if (screen == Screen.home) await openPendingProgressAction();
  }

  @override
  Widget build(BuildContext context) {
    final title = switch (screen) {
      Screen.loading => 'حساب کاربری',
      Screen.phone => 'ورود به وینکست',
      Screen.code => 'تأیید شمارهٔ موبایل',
      Screen.profile => 'تکمیل پروفایل',
      Screen.home => 'خانهٔ وینکست',
    };
    final intercept =
        screen == Screen.code || (screen == Screen.profile && editing);
    return PopScope(
      canPop: !busy && !intercept,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop || busy || !intercept) return;
        if (screen == Screen.code) {
          setState(() {
            error = null;
            screen = Screen.phone;
          });
        } else {
          editing = false;
          screen = Screen.loading;
          run(restore);
        }
      },
      child:
          screen == Screen.phone ||
              screen == Screen.code ||
              screen == Screen.profile
          ? LoginPanel(
              step: screen == Screen.phone
                  ? LoginStep.phone
                  : screen == Screen.code
                  ? LoginStep.code
                  : LoginStep.profile,
              phone: phone,
              code: code,
              name: name,
              birth: birth,
              error: error,
              photo: photo,
              busy: busy,
              resendAt: resendAt,
              formattedPhone:
                  '+98 ' +
                  national.replaceFirstMapped(
                    RegExp(r'^(\d{3})(\d{3})(\d{4})$'),
                    (m) => '${m[1]} ${m[2]} ${m[3]}',
                  ),
              submit: () => run(submit),
              resend: () => run(requestOtp),
              changePhone: () => setState(() {
                error = null;
                screen = Screen.phone;
              }),
              pickPhoto: () => run(choosePhoto),
              openSport: () => run(() => platform.invokeMethod<void>('openSport')),
              openProgress: () => run(openProgress),
              openHelp: openHelp,
              openSampleAccount: () => run(() => platform.invokeMethod<void>('openSampleAccount')),
              skip: () => setState(() {
                pendingProgressAction = null;
                name.text = savedName;
                error = null;
                editing = false;
                screen = Screen.home;
              }),
            )
          : Scaffold(
              appBar: AppBar(
                title: const Text('WINEXT'),
                leading: screen == Screen.home ? IconButton(
                  tooltip: 'منوی پروفایل', icon: const Icon(Icons.menu),
                  onPressed: busy ? null : () => run(() => platform.invokeMethod<void>('openSampleAccount')),
                ) : null,
              ),
              body: SafeArea(
                child: ListView(
                  padding: const EdgeInsets.all(24),
                  children: [
                    Text(
                      title,
                      style: Theme.of(context).textTheme.headlineMedium,
                    ),
                    if (screen == Screen.home) ...[
                      OutlinedButton.icon(
                        onPressed: busy ? null : () => run(openProgress),
                        icon: const Icon(Icons.trending_up),
                        label: const Text('پیشرفت'),
                      ),
                      Text(
                        name.text.isEmpty ? 'خوش آمدید' : 'سلام، ${name.text}',
                      ),
                      FilledButton.icon(
                        onPressed: busy || token==null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => DuelLobby(api: api, token: token!))),
                        icon: const Icon(Icons.sports_martial_arts),
                        label: const Text('دوئل‌ها'),
                      ),
                      FilledButton.icon(
                        onPressed: busy ? null : () => run(() => platform.invokeMethod<void>('openPractice')),
                        icon: const Icon(Icons.videocam_outlined),
                        label: const Text('تمرین با دوربین'),
                      ),
                      FilledButton.icon(
                        onPressed: busy ? null : () => run(() => platform.invokeMethod<void>('openSport')),
                        icon: const Icon(Icons.directions_run),
                        label: const Text('دویدن و یویوتست'),
                      ),
                      FilledButton.icon(
                        onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => const SampleChallenge(),
                          ),
                        ),
                        icon: const Icon(Icons.calendar_today_outlined),
                        label: const Text('مشاهدهٔ چالش نمونه'),
                      ),
                      TextButton(
                        onPressed: () => run(() async {
                          await restore();
                          editing = true;
                          screen = Screen.profile;
                        }),
                        child: const Text('پروفایل من'),
                      ),
                    ] else if (busy)
                      const LinearProgressIndicator()
                    else
                      TextButton(
                        onPressed: () => run(restore),
                        child: const Text('تلاش دوباره'),
                      ),
                    HelpLinks(open: openHelp),
                    if (error != null) Text(error!),
                  ],
                ),
              ),
            ),
    );
  }
}

class SampleChallenge extends StatelessWidget {
  const SampleChallenge({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('باشگاه ۵ صبحی‌ها')),
    body: ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Center(child: ClipRRect(
          borderRadius: BorderRadius.circular(20),
          child: Image.asset('assets/challenge/morning-club.webp', width:124, height:124,
              fit:BoxFit.contain, excludeFromSemantics:true),
        )),
        const SizedBox(height:16),
        const Text('چالش نمونه · ۵ روز'),
        const Text('هر صبح یک تمرین کوتاه برای شروع روز انجام دهید.'),
        const Divider(),
        const Row(children: [Icon(Icons.event_available, size:28), SizedBox(width:8), Text('روز اول')]),
        const Text('پس از بیدارشدن، هدف امروزتان را یادداشت کنید.'),
      ],
    ),
  );
}
