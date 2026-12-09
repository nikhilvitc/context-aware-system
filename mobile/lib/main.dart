import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import 'app_controller.dart';
import 'home_page.dart';
import 'kids_theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(Tap2ExplainApp(controller: AppController()));
}

class Tap2ExplainApp extends StatelessWidget {
  const Tap2ExplainApp({super.key, required this.controller});

  final AppController controller;

  @override
  Widget build(BuildContext context) {
    final textTheme = GoogleFonts.nunitoTextTheme().apply(
      bodyColor: Kids.ink,
      displayColor: Kids.ink,
    );
    return MaterialApp(
      title: 'Tap2Explain',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        scaffoldBackgroundColor: Kids.paper,
        colorScheme: const ColorScheme.light(
          primary: Kids.ink,
          surface: Kids.paper,
          onSurface: Kids.ink,
        ),
        textTheme: textTheme,
        checkboxTheme: const CheckboxThemeData(
          side: BorderSide(color: Kids.ink, width: 2),
        ),
      ),
      home: HomePage(controller: controller),
    );
  }
}
