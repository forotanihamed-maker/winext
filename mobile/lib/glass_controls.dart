import 'package:material_ui/material_ui.dart';

/// The native controls keep the blue edge and dark centre of the sports cards.
ButtonStyle winextGlassButton({bool primary = false}) {
  final radius = BorderRadius.circular(16);
  return ButtonStyle(
    minimumSize: const WidgetStatePropertyAll(Size(44, 49)),
    shape: WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: radius)),
    foregroundColor: WidgetStateProperty.resolveWith(
      (states) => states.contains(WidgetState.disabled)
          ? const Color(0xff9aaeb9)
          : const Color(0xffedfbff),
    ),
    iconSize: const WidgetStatePropertyAll(28),
    backgroundBuilder: (context, states, child) {
      final disabled = states.contains(WidgetState.disabled);
      final active =
          states.contains(WidgetState.pressed) ||
          states.contains(WidgetState.focused);
      final colors = disabled
          ? const [
              Color(0xff304147),
              Color(0xff1d2b33),
              Color(0xff142127),
              Color(0xff25363e),
            ]
          : primary
          ? const [
              Color(0xff479bdd),
              Color(0xff175d9e),
              Color(0xff092748),
              Color(0xff155778),
            ]
          : const [
              Color(0xff26495b),
              Color(0xff102b40),
              Color(0xff071322),
              Color(0xff1a3849),
            ];
      return DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: radius,
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            stops: const [0, .22, .72, 1],
            colors: colors,
          ),
          border: Border.all(
            color: active
                ? const Color(0xffd1fbff)
                : disabled
                ? const Color(0xff48616a)
                : const Color(0xff5d9bb4),
          ),
        ),
        child: child,
      );
    },
  );
}
