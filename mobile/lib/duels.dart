import 'dart:async';
import 'dart:math';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'account_api.dart';
import 'round_clock.dart';

const moves = {'push_up': 'شنا سوئدی', 'plank': 'پلانک', 'squat': 'اسکات'};
const states = {
  'waiting': 'در انتظار حریف',
  'paired': 'هر دو جایگاه تکمیل شد',
  'finished': 'پایان‌یافته',
  'expired': 'مهلت پذیرش تمام شد',
  'cancelled': 'لغو شد',
};
final validId = RegExp(
  r'^[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}$',
);
String newId() {
  final random = Random.secure(),
      bytes = List.generate(16, (_) => random.nextInt(256));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return [
    hex.substring(0, 8),
    hex.substring(8, 12),
    hex.substring(12, 16),
    hex.substring(16, 20),
    hex.substring(20),
  ].join('-');
}

String fa(dynamic n) => n.toString().replaceAllMapped(
  RegExp(r'[0-9]'),
  (m) => '۰۱۲۳۴۵۶۷۸۹'[int.parse(m[0]!)],
);
String timeLabel(BuildContext ctx, dynamic utc) {
  if (utc == null) return 'پس از پیوستن حریف';
  final d = DateTime.parse(utc as String).toLocal(),
      loc = MaterialLocalizations.of(ctx);
  return '${loc.formatMediumDate(d)} · ${TimeOfDay.fromDateTime(d).format(ctx)}';
}

class DuelLobby extends StatefulWidget {
  final AccountApi api;
  final String token;
  final Map<String, String> initialOptions;
  const DuelLobby({super.key, required this.api, required this.token, this.initialOptions = const {}});
  @override
  State<DuelLobby> createState() => _DuelLobbyState();
}

class _DuelLobbyState extends State<DuelLobby> {
  final code = TextEditingController(), opinion = TextEditingController();
  int audienceTab = 0;
  String commentId = '', submittedText = '';
  bool writing = false;
  String filter = '', move = 'push_up';
  int rounds = 1, revision = 0;
  bool form = false, busy = false, listed = true;
  TimeOfDay? time;
  String? roomId, error, signature, requestId, scheduled;
  Map<String, dynamic>? room, lobby;
  Timer? timer;
  Future<Map<String, dynamic>> api(
    String path, {
    String method = 'GET',
    Map<String, dynamic>? data,
  }) =>
      widget.api.request(path, method: method, token: widget.token, data: data);
  @override
  void initState() {
    super.initState();
    final options = widget.initialOptions;
    final id = options['room'] ?? '';
    if (validId.hasMatch(id)) {
      roomId = id;
    } else if (options['new'] == '1') {
      form = true;
      final selected = options['exercise'];
      if (moves.containsKey(selected)) move = selected!;
      final count = int.tryParse(options['rounds'] ?? '');
      if (count != null && count >= 1 && count <= 3) rounds = count;
      final clock = options['time'] ?? '';
      if (RegExp(r'^([01]\d|2[0-3]):[0-5]\d$').hasMatch(clock)) {
        final parts = clock.split(':').map(int.parse).toList();
        time = TimeOfDay(hour: parts[0], minute: parts[1]);
      }
    }
    load();
  }

  @override
  void dispose() {
    timer?.cancel();
    code.dispose();
    opinion.dispose();
    super.dispose();
  }

  Future<void> load() async {
    timer?.cancel();
    final version = ++revision;
    if (form) return;
    try {
      Map<String,dynamic> value;
      if (roomId == null) {
        value = await api('/duels${filter.isEmpty ? '' : '?exercise=$filter'}');
      } else {
        try {
          value = await api('/duels/$roomId/preview');
        } on AccountError catch (e) {
          if (e.code != 'duel_not_found') rethrow;
          value = {'status':'paired'};
        }
        if (value['status'] == 'paired' || value['status'] == 'finished') {
          final audience = await api('/duels/$roomId/audience');
          value = {...value,...audience,'status':audience['finished']==true?'finished':'paired'};
        }
      }
      if (!mounted || version != revision) return;
      setState(() {
        if (roomId == null) {
          lobby = value;
        } else {
          room = value;
        }
        error = null;
      });
      timer = Timer(const Duration(seconds: 4), load);
    } catch (e) {
      if (mounted && version == revision) setState(() => error = e.toString());
    }
  }

  void navigate({String? id, bool create = false}) {
    timer?.cancel();
    revision++;
    setState(() {
      roomId = id;
      form = create;
      room = null;
      audienceTab=0; writing=false; opinion.clear(); submittedText='';
      error = null;
      signature = null;
      if (create) {
        move = 'push_up';
        rounds = 1;
        listed = true;
        time = null;
      }
    });
    if (!create) load();
  }

  Future<void> act(Future<void> Function() task) async {
    if (busy) return;
    timer?.cancel();
    revision++;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await task();
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> createRoom() async {
    final key = '$move/$rounds/$listed/$time';
    if (key != signature) {
      signature = key;
      requestId = newId();
      scheduled = null;
      if (time != null) {
        final now = DateTime.now();
        var d = DateTime(
          now.year,
          now.month,
          now.day,
          time!.hour,
          time!.minute,
        );
        if (!d.isAfter(now))
          d = DateTime(
            now.year,
            now.month,
            now.day + 1,
            time!.hour,
            time!.minute,
          );
        scheduled = d.toUtc().toIso8601String();
      }
    }
    await api(
      '/duels/$requestId',
      method: 'PUT',
      data: {
        'exercise': move,
        'roundCount': rounds,
        'roundSeconds': 60,
        'listed': listed,
        'scheduledAt': scheduled,
      },
    );
    if (mounted) navigate(id: requestId);
  }

  Widget hero() => Image.asset('assets/duels/arena.webp', fit: BoxFit.contain);
  Widget card(dynamic r) {
    final key = r['exercise'] as String;
    final photo = key == 'push_up'
        ? 'push-card'
        : key == 'plank'
        ? 'plank-card'
        : 'squat';
    return Card(
      clipBehavior: Clip.antiAlias,
      color: const Color(0xff071928),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18),
          side: const BorderSide(color: Color(0xff3e849e))),
      child: InkWell(
        onTap: () => navigate(id: r['id'] as String),
        child: Stack(
          children: [
            Positioned.fill(child: Align(alignment: Alignment.centerRight,
              child: FractionallySizedBox(widthFactor: .48, heightFactor: 1,
                child: Image.asset('assets/duels/$photo.webp', fit: BoxFit.cover, excludeFromSemantics: true)))),
            const Positioned.fill(child: DecoratedBox(decoration: BoxDecoration(
              gradient: LinearGradient(begin: Alignment.centerLeft, end: Alignment.centerRight,
                colors: [Color(0xff071725),Color(0xff071725),Color(0xbc071725),Color(0x00071725)],
                stops: [0,.45,.60,.84])))),
            ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 128),
              child: Align(alignment: Alignment.centerLeft,
                child: FractionallySizedBox(widthFactor: .60, child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(moves[key]!, style: Theme.of(context).textTheme.titleLarge),
                    Text("${r['hostName'] ?? 'ورزشکار وینکست'} · ${fa(r['roundCount'])} راند"),
                    Text(timeLabel(context, r['scheduledAt'])),
                    const Icon(Icons.chevron_left, size: 27, color: Color(0xff91dcff)),
                  ]),
                )),
              ),
            ),
          ],
        ),
      ),
    );
  }

  List<Widget> listView() => [
    TextField(
      controller: code,
      decoration: InputDecoration(
        labelText: 'جست‌وجو با کد دعوت',
        suffixIcon: IconButton(
          icon: const Icon(Icons.search),
          onPressed: () {
            final id = code.text.trim();
            if (validId.hasMatch(id)) {
              navigate(id: id);
            } else {
              setState(() => error = 'کد دعوت معتبر نیست.');
            }
          },
        ),
      ),
    ),
    FilledButton(
      onPressed: () => navigate(create: true),
      child: const Text('＋ ایجاد دوئل'),
    ),
    DropdownButton<String>(
      value: filter,
      isExpanded: true,
      items: [
        const DropdownMenuItem(value: '', child: Text('همهٔ حرکت‌ها')),
        for (final e in moves.entries)
          DropdownMenuItem(value: e.key, child: Text(e.value)),
      ],
      onChanged: (v) {
        setState(() => filter = v ?? '');
        load();
      },
    ),
    if (lobby == null && error == null) const LinearProgressIndicator(),
    if ((lobby?['mine'] as List? ?? []).isNotEmpty) const Text('اتاق‌های من'),
    for (final r in lobby?['mine'] ?? []) card(r),
    if ((lobby?['paired'] as List? ?? []).isNotEmpty) const Text('دوئل‌های فعال'),
    for (final r in lobby?['paired'] ?? []) card(r),
    const Text('در انتظار حریف'),
    if (lobby != null && (lobby!['open'] as List).isEmpty)
      const Text('دوئل بازی برای این انتخاب وجود ندارد.'),
    for (final r in lobby?['open'] ?? []) card(r),
  ];
  List<Widget> createView() => [
    const Center(child: Text('با دوستت رقابت کن!')),
    hero(),
    const Center(child: Text('حرکت مورد نظر را انتخاب کن')),
    Directionality(
      textDirection: TextDirection.ltr,
      child: Row(
        children: [
          for (final e in moves.entries)
            Expanded(
              child: OutlinedButton(
                style: OutlinedButton.styleFrom(
                  side: BorderSide(
                    color: move == e.key ? Colors.cyanAccent : Colors.blueGrey,
                  ),
                  padding: const EdgeInsets.all(4),
                ),
                onPressed: busy ? null : () => setState(() => move = e.key),
                child: Column(
                  children: [
                    Image.asset('assets/duels/${e.key}.webp', height: (MediaQuery.sizeOf(context).width * .17).clamp(54, 82).toDouble(), fit: BoxFit.contain),
                    Text(e.value),
                  ],
                ),
              ),
            ),
        ],
      ),
    ),
    const Center(child: Text('تعداد راندها')),
    Center(
      child: SegmentedButton<int>(
        segments: [
          for (final n in [1, 2, 3])
            ButtonSegment(value: n, label: Text(fa(n))),
        ],
        selected: {rounds},
        onSelectionChanged: busy
            ? null
            : (s) => setState(() => rounds = s.first),
      ),
    ),
    ListTile(
      title: const Text('زمان برگزاری دوئل'),
      subtitle: Text(time?.format(context) ?? 'پس از پیوستن حریف'),
      trailing: const Icon(Icons.schedule),
      onTap: busy
          ? null
          : () async {
              final t = await showTimePicker(
                context: context,
                initialTime: time ?? TimeOfDay.now(),
              );
              if (mounted && t != null) setState(() => time = t);
            },
    ),
    if (time != null)
      TextButton(
        onPressed: busy ? null : () => setState(() => time = null),
        child: const Text('حذف زمان'),
      ),
    const Text('هر راند ۶۰ ثانیه'),
    CheckboxListTile(
      value: listed,
      onChanged: busy ? null : (v) => setState(() => listed = v ?? true),
      title: const Text('نمایش در فهرست حریفان'),
    ),
    FilledButton.icon(
      onPressed: busy ? null : () => act(createRoom),
      icon: const Icon(Icons.bolt),
      label: const Text('ثبت دوئل'),
    ),
  ];
  List<Widget> pairedView(Map<String, dynamic> r) {
    final names = {'host':(r['hostName'] ?? 'سازندهٔ دوئل').toString(), 'guest':(r['guestName'] ?? 'حریف').toString()};
    final path='/duels/$roomId/audience';
    return [
      Wrap(alignment:WrapAlignment.center, children:[
        for (final (i,title) in ['دوئل فعال','سوابق دوئل','نظرات'].indexed)
          ChoiceChip(label:Text(title),selected:audienceTab==i,onSelected:(_)=>setState(()=>audienceTab=i))]),
      Stack(alignment:Alignment.center,children:[hero(), ColoredBox(color:const Color(0xb0031225),child:Padding(padding:const EdgeInsets.all(10),
        child:Text("${names['host']}   VS   ${names['guest']}",style:Theme.of(context).textTheme.titleLarge)))]),
      if(audienceTab==0) ...[
        Text(moves[r['exercise']]!),Text(states[r['status']]!),
        if(r['status']=='paired' && r['seat']!=null) RoundClock(key:ValueKey(roomId),api:widget.api,id:roomId!,seat:r['seat'],token:widget.token)
      ] else if(audienceTab==1)
        for(final seat in ['host','guest']) ...[
          Text(names[seat]!,style:Theme.of(context).textTheme.titleMedium),
          if((r['history']?[seat] as List? ?? []).isEmpty) const Text('سابقه‌ای برای نمایش وجود ندارد.'),
          for(final row in r['history']?[seat] ?? []) Text("${moves[row['exercise']]} · ${{'win':'برد','loss':'باخت','draw':'مساوی'}[row['result']]}")
        ]
      else ...[
        const Text('پیش‌بینی برنده'),
        Wrap(children:[for(final choice in ['host','close','guest']) ChoiceChip(label:Text(names[choice] ?? 'نزدیک به هم'),
          selected:r['prediction']==choice,onSelected:busy || r['finished']==true ? null : (_)=>act(()async{
            await api('$path/prediction',method:'PUT',data:{'choice':choice});await load();}))]),
        const Text('نظرات'),if((r['comments'] as List? ?? []).isEmpty)const Text('اولین نظر این رقابت را بنویسید.'),
        for(final row in r['comments'] ?? []) ListTile(title:Text(row['name'] ?? 'ورزشکار'),subtitle:Text(row['text'])),
        if(writing) TextField(controller:opinion,maxLength:500,decoration:const InputDecoration(labelText:'متن نظر')),
        OutlinedButton(onPressed:busy?null:()=>act(()async{
          if(!writing){setState(()=>writing=true);return;}
          final text=opinion.text.trim();if(text.isEmpty)return;
          if(text!=submittedText){commentId=newId();submittedText=text;}
          await api('$path/comments/$commentId',method:'PUT',data:{'text':text});
          if(!mounted)return;opinion.clear();submittedText='';setState(()=>writing=false);await load();
        }),child:Text(writing?'ارسال نظر':'نوشتن نظر'))
      ]
    ];
  }
  List<Widget> roomView() {
    final r = room;
    if (r == null) return [if (error == null) const LinearProgressIndicator()];
    if (r['status']=='paired' || r['status']=='finished') return pairedView(r);
    return [
      hero(),
      Text(moves[r['exercise']]!),
      Text(
        "${fa(r['roundCount'])} راند · هر راند ${fa(r['roundSeconds'])} ثانیه",
      ),
      Text(timeLabel(context, r['scheduledAt'])),
      Text(states[r['status']]!),
      if(r['status']=='waiting') OutlinedButton(onPressed:()=>const MethodChannel('ir.winext/account').invokeMethod<void>('openPractice',r['exercise']=='push_up'?'pushup':r['exercise']),child:const Text('تمرین با دوربین')),
      if (r['status'] == 'waiting' && r['seat'] == null)
        FilledButton(
          onPressed: busy
              ? null
              : () => act(() async {
                  await api('/duels/$roomId/accept', method: 'POST');
                  if (mounted) await load();
                }),
          child: const Text('پذیرفتن'),
        ),
      if (r['status'] == 'waiting' && r['seat'] == 'host') ...[
        SelectableText(roomId!, textDirection: TextDirection.ltr),
        OutlinedButton(
          onPressed: () async {
            await Clipboard.setData(ClipboardData(text: roomId!));
            if (mounted)
              ScaffoldMessenger.of(
                context,
              ).showSnackBar(const SnackBar(content: Text('کد دعوت کپی شد')));
          },
          child: const Text('کپی کد دعوت'),
        ),
        TextButton(
          onPressed: busy
              ? null
              : () => act(() async {
                  await api('/duels/$roomId/cancel', method: 'POST');
                  if (mounted) navigate();
                }),
          child: const Text('لغو دوئل'),
        ),
      ],
    ];
  }

  @override
  Widget build(BuildContext context) {
    final detail = form || roomId != null;
    return PopScope(
      canPop: !detail && !busy,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && !busy && detail) navigate();
      },
      child: Scaffold(
        backgroundColor: const Color(0xff020b1a),
        appBar: AppBar(
          title: Text(
            form
                ? '⚔ دوئل'
                : roomId != null
                ? (room?['status']=='paired'||room?['status']=='finished'?'دوئل فعال':'آماده‌سازی دوئل')
                : 'دوئل‌ها',
          ),
          leading: BackButton(
            onPressed: busy
                ? null
                : () {
                    if (detail) {
                      navigate();
                    } else {
                      Navigator.pop(context);
                    }
                  },
          ),
        ),
        body: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 480),
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (error != null) ...[
                    Text(error!),
                    if (!form)
                      TextButton(
                        onPressed: load,
                        child: const Text('تلاش دوباره'),
                      ),
                  ],
                  for (final child
                      in (form
                          ? createView()
                          : roomId == null
                          ? listView()
                          : roomView()))
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: child,
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
