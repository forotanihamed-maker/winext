import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;

import 'account_api.dart';

class RoundClock extends StatefulWidget {
  final AccountApi api;
  final String id, seat, token;
  const RoundClock({
    super.key,
    required this.api,
    required this.id,
    required this.seat,
    required this.token,
  });
  @override
  State<RoundClock> createState() => _RoundClockState();
}

class _RoundClockState extends State<RoundClock> with WidgetsBindingObserver {
  final watch = Stopwatch()..start();
  Map<String, dynamic>? clock;
  io.Socket? socket;
  Timer? poll, tick;
  int anchor = 0, lastResponse = 0, serial = 0, applied = 0;
  int? requested;
  bool foreground = true, failed = false, reading = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    try {
      final uri = widget.api.endpoint('/duel-events');
      socket = io.io(
        uri.origin,
        io.OptionBuilder()
            .setPath(uri.path)
            .setTransports(['websocket'])
            .enableForceNew()
            .disableAutoConnect()
            .setAuth({'duelId': widget.id})
            .setExtraHeaders({'Authorization': 'Bearer ${widget.token}'})
            .build(),
      );
      socket!.onConnect((_) => sync());
      socket!.on('round:changed', (_) => sync());
      socket!.connect();
    } on AccountError {
      /* The API reports configuration errors through sync. */
    }
    sync();
    poll = Timer.periodic(const Duration(milliseconds: 1500), (_) {
      if (!foreground || reading) return;
      if (socket?.connected == true &&
          watch.elapsedMilliseconds - lastResponse < 4500)
        return;
      if (watch.elapsedMilliseconds - lastResponse > 14000) requested = null;
      sync(requested);
    });
    tick = Timer.periodic(const Duration(milliseconds: 150), (_) {
      if (foreground && clock != null) setState(() {});
    });
  }

  Future<void> sync([int? round]) async {
    if (!mounted || !foreground) return;
    final seq = ++serial, sent = watch.elapsedMilliseconds;
    reading = true;
    try {
      final path = '/duels/${widget.id}/clock';
      final value = await widget.api.request(
        round == null ? path : '$path/$round/ready',
        method: round == null ? 'GET' : 'POST',
        token: widget.token,
      );
      final received = watch.elapsedMilliseconds;
      final serverNow = value['serverNow'] as int;
      if (!mounted ||
          (clock != null &&
              (serverNow < clock!['serverNow'] ||
                  (serverNow == clock!['serverNow'] && seq < applied))))
        return;
      setState(() {
        applied = seq;
        clock = value;
        lastResponse = received;
        anchor = (sent + received) ~/ 2;
        if (value['startsAt'] != null || requested != value['round'])
          requested = null;
        failed = false;
      });
    } catch (_) {
      if (mounted && seq >= applied) setState(() => failed = true);
    } finally {
      if (seq == serial) reading = false;
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    foreground = state == AppLifecycleState.resumed;
    if (!foreground) {
      requested = null;
    } else {
      sync();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    socket?.dispose();
    poll?.cancel();
    tick?.cancel();
    watch.stop();
    super.dispose();
  }

  String fa(int n) => n.toString().replaceAllMapped(
    RegExp('[0-9]'),
    (m) => '۰۱۲۳۴۵۶۷۸۹'[int.parse(m[0]!)],
  );
  @override
  Widget build(BuildContext context) {
    final s = clock;
    if (s == null)
      return Text(
        failed
            ? 'در حال برقراری دوبارهٔ ارتباط با ساعت راند…'
            : 'در حال دریافت ساعت راند…',
      );
    final time = (s['serverNow'] as int) + watch.elapsedMilliseconds - anchor;
    final start = s['startsAt'] as int?,
        end = s['endsAt'] as int?,
        opens = s['readyOpensAt'] as int;
    final mine =
        (widget.seat == 'host' ? s['hostReady'] : s['guestReady']) as bool;
    String remaining(int at) =>
        fa(((at - time) / 1000).ceil().clamp(0, 0x7fffffff));
    return Column(
      children: [
        Text("راند ${fa(s['round'] as int)}"),
        if (start == null) ...[
          Text(
            "${s['hostReady'] ? 'میزبان آماده است' : 'در انتظار میزبان'} · ${s['guestReady'] ? 'حریف آماده است' : 'در انتظار حریف'}",
          ),
          FilledButton(
            onPressed: mine || opens > time
                ? null
                : () {
                    requested = s['round'] as int;
                    sync(requested);
                  },
            child: Text(
              opens > time
                  ? 'آمادگی تا ${remaining(opens)} ثانیهٔ دیگر'
                  : mine
                  ? 'آمادگی شما ثبت شد'
                  : 'من آماده‌ام',
            ),
          ),
        ] else if (time < start)
          Text('شروع راند تا ${remaining(start)} ثانیه')
        else if (end != null && time < end)
          Text('راند در جریان است · ${remaining(end)} ثانیه مانده')
        else
          const Text('زمان راند تمام شد'),
        if (failed) const Text('در حال برقراری دوبارهٔ ارتباط با ساعت راند…'),
      ],
    );
  }
}
