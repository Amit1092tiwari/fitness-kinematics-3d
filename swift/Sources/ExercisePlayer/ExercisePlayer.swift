import SwiftUI

/// The player for SwiftUI.
///
///     ExercisePlayer(exercise, sex: .female, library: library)
public struct ExercisePlayer: UIViewRepresentable {
  private let exercise: Exercise
  private let sex: ExerciseSex
  private let library: ExerciseLibrary
  private let playing: Bool
  private let speed: Double
  private let frame: Int?
  private let mistake: Exercise.Mistake?
  private let wrong: Bool
  private let muscle: Int?
  private let theme: ExerciseTheme
  private let accent: Color
  private let onMuscle: ((Int) -> Void)?
  private let onFrame: ((Int) -> Void)?
  private let onReady: (() -> Void)?
  private let onError: ((any Error) -> Void)?

  /// `mistake` moves the camera to that part of the body. With `wrong` false it stays there and shows the good form.
  public init(_ exercise: Exercise, sex: ExerciseSex = .male, library: ExerciseLibrary, playing: Bool = true,
              speed: Double = 1, frame: Int? = nil, mistake: Exercise.Mistake? = nil, wrong: Bool = true,
              muscle: Int? = nil, theme: ExerciseTheme = .softBlue, accent: Color = .red,
              onMuscle: ((Int) -> Void)? = nil, onFrame: ((Int) -> Void)? = nil,
              onReady: (() -> Void)? = nil, onError: ((any Error) -> Void)? = nil) {
    self.exercise = exercise
    self.sex = sex
    self.library = library
    self.playing = playing
    self.speed = speed
    self.frame = frame
    self.mistake = mistake
    self.wrong = wrong
    self.muscle = muscle
    self.theme = theme
    self.accent = accent
    self.onMuscle = onMuscle
    self.onFrame = onFrame
    self.onReady = onReady
    self.onError = onError
  }

  public final class Coordinator {
    var shown: String?
    var muscle: Int?
    var frame: Int?
    var wasPlaying = true
  }

  public func makeCoordinator() -> Coordinator { Coordinator() }

  public func makeUIView(context: Context) -> ExercisePlayerView { ExercisePlayerView() }

  public func updateUIView(_ view: ExercisePlayerView, context: Context) {
    let model = "\(exercise.id)-\(sex.rawValue)"
    view.onMuscle = onMuscle
    view.onFrame = onFrame
    view.onReady = onReady
    view.onError = onError
    view.theme = theme
    view.speed = speed
    view.playing = playing
    view.wrong = wrong
    view.mistake = mistake
    view.setAccent(UIColor(accent))
    if context.coordinator.shown != model {
      context.coordinator.shown = model
      context.coordinator.muscle = nil
      view.load(exercise, sex, from: library, accent: UIColor(accent))
    }
    if let muscle, context.coordinator.muscle != muscle {
      context.coordinator.muscle = muscle
      view.select(muscle: muscle)
    }
    if context.coordinator.frame != frame || (!playing && context.coordinator.wasPlaying && frame != nil) {
      context.coordinator.frame = frame
      if let frame { view.currentFrame = frame }
    }
    context.coordinator.wasPlaying = playing
  }
}
