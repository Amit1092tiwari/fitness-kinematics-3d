import Foundation

public enum ExerciseSex: String, CaseIterable, Sendable { case male, female }

/// One entry of `catalog.json`.
public struct Exercise: Decodable, Identifiable, Hashable, Sendable {
  public struct Muscle: Decodable, Hashable, Sendable {
    public let name: String
    /// The hardest working muscle has 1.
    public let share: Float
  }
  public struct Mistake: Decodable, Identifiable, Hashable, Sendable {
    public let id: String
    public let region: String
    public let label: String
  }

  public let id: String
  public let name: String
  public let frames: Int
  public let fps: Int
  public let muscles: [Muscle]
  public let mistakes: [Mistake]
}

/// The `data` folder of this repository, or a copy with only the exercises you need.
public struct ExerciseLibrary: Sendable {
  public let folder: URL
  private let cache = Cache()

  public init(folder: URL) {
    self.folder = folder
  }

  private final class Cache: @unchecked Sendable {
    private let lock = NSLock()
    private var rigs = [String: (asset: ExerciseAsset, hash: String)]()
    private var equipment = [String: ExerciseAsset]()

    func rig(named name: String, from folder: URL) throws -> (asset: ExerciseAsset, hash: String) {
      lock.lock()
      if let cached = rigs[name] {
        lock.unlock()
        return cached
      }
      lock.unlock()
      let asset = try ExerciseAsset(shared: folder.appending(path: "rigs/\(name)"))
      let entry = (asset, asset.sha256())
      lock.lock()
      rigs[name] = entry
      lock.unlock()
      return entry
    }

    func equipment(named name: String, from folder: URL) throws -> ExerciseAsset {
      lock.lock()
      if let cached = equipment[name] {
        lock.unlock()
        return cached
      }
      lock.unlock()
      let asset = try ExerciseAsset(shared: folder.appending(path: "equipment/\(name)"))
      lock.lock()
      equipment[name] = asset
      lock.unlock()
      return asset
    }
  }

  public func exercises() throws -> [Exercise] {
    try JSONDecoder().decode([Exercise].self, from: Data(contentsOf: folder.appending(path: "catalog.json")))
  }

  func skin(_ sex: ExerciseSex) -> URL {
    folder.appending(path: "skins/\(sex.rawValue).jpg")
  }

  struct Assets: Sendable {
    let clip, rig: ExerciseAsset
    /// Everything else the clip needs, by name.
    let equipment: [String: ExerciseAsset]
  }

  func assets(for model: String) throws -> Assets {
    let file = folder.appending(path: "clips/\(model).bin")
    let clip = try ExerciseAsset(clip: Data(contentsOf: file, options: .mappedIfSafe))
    guard let name = clip.header.rig else { throw ExerciseAsset.Failure.invalidAsset }
    let rig = try cache.rig(named: name, from: folder)
    guard rig.hash == clip.header.rigHash else { throw ExerciseAsset.Failure.invalidAsset }
    let h = clip.header
    let names = Set([h.stationary, h.prop].compactMap { $0 } + (h.pieces ?? []).map(\.name) + (h.rigid ?? []))
    var equipment = [String: ExerciseAsset]()
    for name in names { equipment[name] = try cache.equipment(named: name, from: folder) }
    return Assets(clip: clip, rig: rig.asset, equipment: equipment)
  }
}
