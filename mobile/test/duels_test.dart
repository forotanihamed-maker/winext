import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:winext_mobile/account_api.dart';
import 'package:winext_mobile/duels.dart';

class LobbyApi extends AccountApi {
  String? created;
  int? start;
  @override
  Uri endpoint(String path) => throw const AccountError('fixture');
  final room = <String, dynamic>{
    'exercise': 'plank',
    'hostName': 'مربی',
    'roundCount': 2,
    'roundSeconds': 60,
    'scheduledAt': null,
    'listed': true,
    'seat': null,
    'status': 'waiting',
  };
  @override
  Future<Map<String, dynamic>> request(
    String path, {
    String method = 'GET',
    String? token,
    Map<String, dynamic>? data,
  }) async {
    if (path == '/duels') return {'mine': [], 'open': []};
    if(path.endsWith('/audience')) return {...room,'guestName':'حریف','finished':false,'comments':[],'history':{'host':[],'guest':[]}};
    if (method == 'PUT') {
      created = path.split('/').last;
      room.addAll(data!);
      room.addAll({'id': created, 'seat': 'host'});
      return room;
    }
    if (path.endsWith('/1/ready')) start = 103000;
    if (path.contains('/clock'))
      return {
        'round': 1,
        'serverNow': 100000,
        'readyOpensAt': 0,
        'hostReady': true,
        'guestReady': start != null,
        'startsAt': start,
        'endsAt': start == null ? null : start! + 60000,
      };
    if (path.endsWith('/preview')) return room;
    if (path.endsWith('/accept')) {
      room['seat'] = 'guest';
      room['status'] = 'paired';
      return room;
    }
    throw StateError(path);
  }
}

void main() {
  testWidgets('keeps the move and round count selected in Progress', (tester) async {
    final api = LobbyApi();
    await tester.pumpWidget(MaterialApp(home: DuelLobby(api: api, token: 'host',
      initialOptions: const {'new': '1', 'exercise': 'plank', 'rounds': '3'})));
    await tester.pumpAndSettle();
    final submit = find.text('ثبت دوئل');
    await tester.ensureVisible(submit);
    await tester.tap(submit);
    await tester.pumpAndSettle();
    expect(api.room['exercise'], 'plank');
    expect(api.room['roundCount'], 3);
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets('create a room and let another account accept its code', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(720, 1200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final api = LobbyApi();
    Future<void> start(String token) async {
      await tester.pumpWidget(
        MaterialApp(
          home: DuelLobby(key: ValueKey(token), api: api, token: token),
        ),
      );
      await tester.pumpAndSettle();
    }

    Future<void> tap(String label) async {
      final f = find.text(label).last;
      await tester.ensureVisible(f);
      await tester.tap(f);
      await tester.pumpAndSettle();
    }

    await start('host');
    await tap('＋ ایجاد دوئل');
    await tap('اسکات');
    await tap('۲');
    await tap('ثبت دوئل');
    expect(api.room['exercise'], 'squat');
    expect(api.room['roundCount'], 2);
    expect(find.text('در انتظار حریف'), findsOneWidget);
    api.room['seat'] = null;
    await start('guest');
    await tester.enterText(find.byType(TextField), api.created!);
    await tester.tap(find.byIcon(Icons.search));
    await tester.pumpAndSettle();
    await tap('پذیرفتن');
    expect(find.text('هر دو جایگاه تکمیل شد'), findsOneWidget);
    await tap('من آماده‌ام');
    expect(find.textContaining('شروع راند تا'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
}
