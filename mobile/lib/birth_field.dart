import 'package:material_ui/material_ui.dart';
import 'account_api.dart';

class BirthField extends StatefulWidget {
  final String initial;
  final ValueChanged<String> onChanged;
  final bool enabled;
  const BirthField({
    super.key,
    required this.initial,
    required this.onChanged,
    required this.enabled,
  });
  @override
  State<BirthField> createState() => _BirthFieldState();
}

class _BirthFieldState extends State<BirthField> {
  static const months = [
    'فروردین',
    'اردیبهشت',
    'خرداد',
    'تیر',
    'مرداد',
    'شهریور',
    'مهر',
    'آبان',
    'آذر',
    'دی',
    'بهمن',
    'اسفند',
  ];
  late final TextEditingController year;
  int? month, day;

  @override
  void initState() {
    super.initState();
    final parts = widget.initial.split('/');
    year = TextEditingController(text: parts.first);
    if (parts.length == 3) {
      month = int.tryParse(parts[1]);
      day = int.tryParse(parts[2]);
    }
  }

  @override
  void dispose() {
    year.dispose();
    super.dispose();
  }

  void emit() =>
      widget.onChanged('${asciiDigits(year.text)}/${month ?? ''}/${day ?? ''}');
  Widget select(
    String label,
    int? current,
    List<String> labels,
    ValueChanged<int?> change,
  ) => InputDecorator(
    decoration: InputDecoration(
      labelText: label,
      border: const OutlineInputBorder(),
    ),
    child: DropdownButtonHideUnderline(
      child: DropdownButton<int>(
        value: current,
        hint: Text(label),
        isDense: true,
        isExpanded: true,
        items: [
          for (var i = 0; i < labels.length; i++)
            DropdownMenuItem(value: i + 1, child: Text(labels[i])),
        ],
        onChanged: widget.enabled
            ? (v) {
                setState(() => change(v));
                emit();
              }
            : null,
      ),
    ),
  );
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      const Text('تاریخ تولد شمسی'),
      const SizedBox(height: 8),
      Row(
        children: [
          Expanded(
            child: TextField(
              controller: year,
              enabled: widget.enabled,
              maxLength: 4,
              decoration: const InputDecoration(
                labelText: 'سال',
                counterText: '',
                border: OutlineInputBorder(),
              ),
              keyboardType: TextInputType.number,
              textDirection: TextDirection.ltr,
              onChanged: (_) => emit(),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            flex: 2,
            child: select('ماه', month, months, (v) => month = v),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: select(
              'روز',
              day,
              List.generate(31, (i) => (i + 1).toString()),
              (v) => day = v,
            ),
          ),
        ],
      ),
      const SizedBox(height: 16),
    ],
  );
}
