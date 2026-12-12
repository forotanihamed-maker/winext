import 'dart:async';
import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'birth_field.dart';
import 'account_api.dart' show asciiDigits;

enum LoginStep { phone, code, profile }

class HelpLinks extends StatelessWidget {
  final ValueChanged<String> open;
  const HelpLinks({super.key, required this.open});

  @override
  Widget build(BuildContext context) => Wrap(
    alignment: WrapAlignment.center,
    children: [
      TextButton(onPressed: () => open('tutorial'), child: const Text('آموزش برنامه')),
      TextButton(onPressed: () => open('about'), child: const Text('درباره ما و قوانین')),
    ],
  );
}

const _lime = Color(0xffcef123);
const _edge = Color(0xff2b3447);
const _panel = Color(0xff040714);

class LoginPanel extends StatefulWidget {
  final LoginStep step;
  final ValueChanged<String> openHelp;
  final TextEditingController phone, code, name, birth;
  final String? error;
  final String photo, formattedPhone;
  final DateTime? resendAt;
  final bool busy;
  final VoidCallback submit, resend, changePhone, pickPhoto, skip, openSport, openSampleAccount, enterDemo;
  final VoidCallback? openProgress;
  const LoginPanel({
    super.key,
    required this.step,
    required this.phone,
    required this.code,
    required this.name,
    required this.birth,
    required this.error,
    required this.photo,
    required this.formattedPhone,
    required this.resendAt,
    required this.busy,
    required this.submit,
    required this.resend,
    required this.changePhone,
    required this.pickPhoto,
    required this.skip,
    required this.openSport,
    this.openProgress,
    required this.openSampleAccount,
    required this.enterDemo,
    required this.openHelp,
  });
  @override
  State<LoginPanel> createState() => _LoginPanelState();
}

class _LoginPanelState extends State<LoginPanel> {
  Future<void> showDemoLogin() async {
    var code = '';
    var invalid = false;
    final accepted = await showDialog<bool>(
      context: context,
      builder: (context) => StatefulBuilder(builder: (context, update) {
        void verify() {
          if (asciiDigits(code.trim()) == '1234') {
            Navigator.pop(context, true);
          } else {
            update(() => invalid = true);
          }
        }
        return AlertDialog(
          title: const Text('ورود آزمایشی'),
          content: TextField(
            autofocus: true, keyboardType: TextInputType.number, textDirection: TextDirection.ltr,
            decoration: InputDecoration(labelText: 'کد آزمایشی', helperText: 'برای ورود، کد ۱۲۳۴ را وارد کنید.',
              errorText: invalid ? 'کد آزمایشی درست نیست.' : null),
            onChanged: (value) { code = value; if (invalid) update(() => invalid = false); },
            onSubmitted: (_) => verify(),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('بازگشت')),
            FilledButton(onPressed: verify, child: const Text('ورود')),
          ],
        );
      }),
    );
    if (mounted && accepted == true) widget.enterDemo();
  }

  Timer? timer;
  int get seconds {
    final ms = widget.resendAt?.difference(DateTime.now()).inMilliseconds ?? 0;
    return ms <= 0 ? 0 : (ms / 1000).ceil();
  }

  void startTimer() {
    timer?.cancel();
    if (widget.step == LoginStep.code && seconds > 0) {
      timer = Timer.periodic(const Duration(seconds: 1), (t) {
        setState(() {});
        if (seconds == 0) t.cancel();
      });
    }
  }

  @override
  void initState() {
    super.initState();
    startTimer();
  }

  @override
  void didUpdateWidget(covariant LoginPanel old) {
    super.didUpdateWidget(old);
    if (old.step != widget.step || old.resendAt != widget.resendAt)
      startTimer();
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  Widget caption(String text) => Align(
    alignment: Alignment.centerLeft,
    child: Text(text, style: const TextStyle(color: _lime)),
  );
  Widget section(Widget child) => Container(
    width: double.infinity,
    padding: const EdgeInsets.all(10),
    decoration: BoxDecoration(
      color: _panel,
      border: Border.all(color: _edge),
      borderRadius: BorderRadius.circular(13),
    ),
    child: child,
  );
  Widget art(String name, double height) => Image.asset(
    'assets/onboarding/$name.webp',
    height: height,
    fit: BoxFit.contain,
    excludeFromSemantics: true,
  );
  Widget phoneField() => Column(
    children: [
      caption('شماره موبایل'),
      const SizedBox(height: 6),
      Directionality(
        textDirection: TextDirection.ltr,
        child: TextField(
          controller: widget.phone,
          enabled: !widget.busy,
          keyboardType: TextInputType.phone,
          autofillHints: const [AutofillHints.telephoneNumberNational],
          decoration: InputDecoration(
            hintText: '912 345 6789',
            prefixIcon: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10),
              child: DropdownButtonHideUnderline(
                child: DropdownButton<String>(
                  value: '+98',
                  isDense: true,
                  icon: const Icon(Icons.expand_more, size: 22, color: _lime),
                  items: const [
                    DropdownMenuItem(value: '+98', child: Text('+98')),
                  ],
                  onChanged: widget.busy ? null : (_) {},
                ),
              ),
            ),
          ),
        ),
      ),
    ],
  );
  Widget codeField() => section(
    Column(
      children: [
        const Text('کد تأیید را وارد کنید'),
        const SizedBox(height: 12),
        Directionality(
          textDirection: TextDirection.ltr,
          child: Stack(
            alignment: Alignment.center,
            children: [
              ValueListenableBuilder<TextEditingValue>(
                valueListenable: widget.code,
                builder: (_, val, __) => Row(
                  children: [
                    for (var i = 0; i < 6; i++)
                      Expanded(
                        child: Container(
                          height: 48,
                          alignment: Alignment.center,
                          margin: const EdgeInsets.symmetric(horizontal: 2),
                          decoration: BoxDecoration(
                            border: Border.all(
                              color: i == val.selection.extentOffset.clamp(0, 5)
                                  ? _lime
                                  : _edge,
                            ),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            i < val.text.length ? val.text[i] : '–',
                            style: const TextStyle(fontSize: 21),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              Opacity(
                opacity: 0,
                alwaysIncludeSemantics: true,
                child: TextField(
                  controller: widget.code,
                  enabled: !widget.busy,
                  keyboardType: TextInputType.number,
                  inputFormatters: [
                    FilteringTextInputFormatter.allow(RegExp('[0-9۰-۹٠-٩]')),
                    LengthLimitingTextInputFormatter(6),
                  ],
                  autofillHints: const [AutofillHints.oneTimeCode],
                  decoration: const InputDecoration(labelText: 'کد تأیید'),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Text(
          seconds > 0
              ? 'ارسال مجدد کد تا ${seconds ~/ 60}:${(seconds % 60).toString().padLeft(2, '0')}'
              : 'امکان ارسال مجدد کد فراهم است',
          style: const TextStyle(color: _lime, fontSize: 13),
        ),
      ],
    ),
  );
  Widget profileFields() => Column(
    children: [
      caption('تصویر پروفایل'),
      section(
        Center(
          child: OutlinedButton(
            onPressed: widget.busy ? null : widget.pickPhoto,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const SizedBox(height: 6),
                if (widget.photo.isEmpty)
                  art('camera', 49)
                else
                  Image.memory(
                    base64Decode(widget.photo),
                    width: 50,
                    height: 45,
                    fit: BoxFit.cover,
                  ),
                Text(widget.photo.isEmpty ? 'اضافه کردن عکس' : 'تغییر عکس'),
                const SizedBox(height: 4),
              ],
            ),
          ),
        ),
      ),
      const SizedBox(height: 8),
      caption('نام کاربری'),
      TextField(
        controller: widget.name,
        enabled: !widget.busy,
        maxLength: 80,
        autofillHints: const [AutofillHints.nickname],
        decoration: const InputDecoration(
          hintText: 'نام کاربری خود را وارد کنید',
          suffixIcon: Icon(Icons.person_outline),
          counterText: '',
        ),
      ),
      const SizedBox(height: 8),
      BirthField(
        initial: widget.birth.text,
        enabled: !widget.busy,
        onChanged: (v) => widget.birth.text = v,
      ),
    ],
  );
  @override
  Widget build(BuildContext context) {
    final step = widget.step;
    final code = step == LoginStep.code;
    final height = MediaQuery.sizeOf(context).height;
    final title = switch (step) {
      LoginStep.phone => 'ورود به وینکست',
      LoginStep.code => 'تأیید شماره موبایل',
      LoginStep.profile => 'تکمیل پروفایل',
    };
    final intro = switch (step) {
      LoginStep.phone => 'برای ادامه، شماره موبایل خود را وارد کنید',
      LoginStep.code => 'کد ۶ رقمی ارسال شده به شماره',
      LoginStep.profile => 'لطفاً نام کاربری و تصویر پروفایل خود را وارد کنید',
    };
    final action = switch (step) {
      LoginStep.phone => 'ارسال کد تأیید',
      LoginStep.code => 'تأیید و ادامه',
      LoginStep.profile => 'تکمیل و شروع',
    };
    return Scaffold(
      backgroundColor: const Color(0xff02030a),
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, box) => SingleChildScrollView(
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: box.maxHeight),
              child: Center(
                child: Container(
                  constraints: const BoxConstraints(maxWidth: 395),
                  margin: const EdgeInsets.all(7),
                  padding: const EdgeInsets.fromLTRB(17, 19, 17, 12),
                  decoration: BoxDecoration(
                    color: const Color(0xff020410),
                    border: Border.all(color: _edge),
                    borderRadius: BorderRadius.circular(24),
                  ),
                  child: Column(
                    children: [
                      step == LoginStep.phone
                          ? Tooltip(
                              message: 'منوی پروفایل',
                              child: Semantics(
                                button: true, label: 'WINEXT.app',
                                child: GestureDetector(
                                  behavior: HitTestBehavior.opaque,
                                  onTap: widget.busy ? null : widget.openSampleAccount,
                                  child: SizedBox(width: 168, height: 47, child: art('brand', 47)),
                                ),
                              ),
                            )
                          : Semantics(label: 'WINEXT.app', child: art('brand', 47)),
                      const SizedBox(height: 13),
                      Semantics(
                        label: 'مرحله ${step.index + 1} از ۳',
                        child: Directionality(
                          textDirection: TextDirection.ltr,
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              for (var i = 0; i < 3; i++) ...[
                                if (i != 0)
                                  Container(width: 20, height: 1, color: _edge),
                                Container(
                                  width: 65,
                                  height: 26,
                                  alignment: Alignment.center,
                                  decoration: BoxDecoration(
                                    color: i == step.index ? _lime : _panel,
                                    borderRadius: BorderRadius.circular(20),
                                    border: Border.all(
                                      color: i == step.index ? _lime : _edge,
                                    ),
                                  ),
                                  child: Text(
                                    '${i + 1}',
                                    style: TextStyle(
                                      color: i == step.index
                                          ? Colors.black
                                          : Colors.white,
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                      art(
                        step.name,
                        (height * (step == LoginStep.profile ? 0.35 : 0.43))
                            .clamp(145, 380)
                            .toDouble(),
                      ),
                      Text(
                        title,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 27,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      Text(
                        intro,
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          color: Color(0xffb8b9c9),
                          fontSize: 14,
                        ),
                      ),
                      if (code)
                        TextButton(
                          onPressed: widget.busy ? null : widget.changePhone,
                          child: Text(
                            widget.formattedPhone,
                            textDirection: TextDirection.ltr,
                            style: const TextStyle(color: _lime, fontSize: 21),
                          ),
                        ),
                      SizedBox(height: step == LoginStep.phone ? 29 : 9),
                      if (step == LoginStep.phone)
                        phoneField()
                      else if (code)
                        codeField()
                      else
                        profileFields(),
                      if (widget.error != null)
                        Semantics(
                          liveRegion: true,
                          child: Text(
                            widget.error!,
                            style: const TextStyle(color: Color(0xffffb6b0)),
                          ),
                        ),
                      SizedBox(height: step == LoginStep.phone ? 27 : 12),
                      DecoratedBox(
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(15),
                          border: Border.all(color: code ? const Color(0xff76daff) : const Color(0xffdaf794)),
                          gradient: LinearGradient(
                            begin: Alignment.topCenter,
                            end: Alignment.bottomCenter,
                            stops: const [0, .25, .79, 1],
                            colors: code
                                ? const [
                                    Color(0xff1ab7f5),
                                    Color(0xff07378a),
                                    Color(0xff071848),
                                    Color(0xff155c97),
                                  ]
                                : const [
                                    Color(0xfff0fc03),
                                    Color(0xffb8db04),
                                    Color(0xff93bd04),
                                    Color(0xffb7e941),
                                  ],
                          ),
                          boxShadow: [
                            BoxShadow(
                              color: (code ? Colors.blue : _lime).withValues(
                                alpha: .28,
                              ),
                              blurRadius: 15,
                            ),
                          ],
                        ),
                        child: TextButton(
                          onPressed: widget.busy ? null : widget.submit,
                          child: SizedBox(
                            width: double.infinity,
                            height: 38,
                            child: Stack(
                              alignment: Alignment.center,
                              children: [
                                Text(
                                  widget.busy ? 'لطفاً صبر کنید…' : action,
                                  style: TextStyle(
                                    fontSize: 21,
                                    fontWeight: FontWeight.bold,
                                    color: code ? Colors.white : Colors.black,
                                  ),
                                ),
                                Align(
                                  alignment: Alignment.centerRight,
                                  child: Icon(
                                    Icons.arrow_forward, size: 31,
                                    textDirection: TextDirection.ltr,
                                    color: code ? Colors.white : Colors.black,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      if (step == LoginStep.phone) ...[
                        TextButton(onPressed: widget.busy ? null : showDemoLogin, child: const Text('ورود آزمایشی با کد ۱۲۳۴')),
                        TextButton(onPressed: widget.busy ? null : widget.openSport, child: const Text('ورزش بدون ورود')),
                        if (widget.openProgress != null)
                          TextButton(onPressed: widget.busy ? null : widget.openProgress, child: const Text('پیشرفت بدون ورود')),
                        HelpLinks(open: widget.openHelp),
                        const Text(
                          'با ورود یا ثبت‌نام در وینکست، شما با شرایط استفاده و سیاست حریم خصوصی موافقت می‌کنید.',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            color: Color(0xffb3b6c1),
                            fontSize: 12,
                          ),
                        ),
                      ] else if (code) ...[
                        const Text('کدی دریافت نکردید؟'),
                        TextButton(
                          onPressed: seconds > 0 || widget.busy
                              ? null
                              : widget.resend,
                          child: const Text('ارسال مجدد'),
                        ),
                      ] else
                        TextButton(
                          onPressed: widget.busy ? null : widget.skip,
                          child: const Text('بعداً انجام می‌دهم'),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
