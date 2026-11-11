use crate::app_state::{AppState, WindowGeometry};
use crate::errors::AppError;
use crate::file_lock::{atomic_write, with_lock};
use crate::markdown::is_supported_document;
use crate::settings::{
    load_application_settings, load_settings as load_settings_file, merge_external_app_settings,
    merge_fold_state, merge_settings, SettingsLoadResult,
};
use crate::sharepoint::{is_spmd_uri, parse_spmd_uri};
use serde::Serialize;
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;
use std::sync::atomic::Ordering;
use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};
use tauri_plugin_opener::OpenerExt;

const MARKDOWN_STYLE_FILENAME: &str = "markdown-style.css";

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownStyleFile {
    pub css: String,
    pub path: String,
    pub revision: String,
}

fn settings_path(app_handle: &AppHandle) -> Result<std::path::PathBuf, String> {
    crate::launch_options::data_dir(app_handle)
        .map(|path| path.join("settings.json"))
        .map_err(|error| error.to_string())
}

fn fold_state_path(app_handle: &AppHandle) -> Result<std::path::PathBuf, String> {
    crate::launch_options::data_dir(app_handle)
        .map(|path| path.join("fold-state.json"))
        .map_err(|error| error.to_string())
}

fn markdown_style_path(app_handle: &AppHandle) -> Result<std::path::PathBuf, String> {
    crate::launch_options::data_dir(app_handle)
        .map(|path| path.join(MARKDOWN_STYLE_FILENAME))
        .map_err(|error| error.to_string())
}

fn markdown_style_revision(css: &str) -> String {
    Sha256::digest(css.as_bytes())
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn markdown_style_result(path: &Path, css: String) -> MarkdownStyleFile {
    MarkdownStyleFile {
        revision: markdown_style_revision(&css),
        css,
        path: path.to_string_lossy().into_owned(),
    }
}

fn load_markdown_style_file(
    path: &Path,
    default_css: &str,
) -> Result<MarkdownStyleFile, String> {
    if !path.exists() {
        with_lock(path, || {
            if !path.exists() {
                atomic_write(path, default_css.as_bytes())?;
            }
            Ok(())
        })
        .map_err(|error| error.to_string())?;
    }
    let css = fs::read_to_string(path)
        .map_err(|error| format!("Markdown CSSの読込に失敗しました: {error}"))?;
    Ok(markdown_style_result(path, css))
}

fn save_markdown_style_file(
    path: &Path,
    css: &str,
) -> Result<MarkdownStyleFile, String> {
    with_lock(path, || atomic_write(path, css.as_bytes())).map_err(|error| error.to_string())?;
    Ok(markdown_style_result(path, css.to_string()))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct WorkArea {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

const MIN_ADJACENT_WINDOW_OUTER_WIDTH: u32 = 200;

fn physical_width(value: u32) -> i32 {
    i32::try_from(value).unwrap_or(i32::MAX)
}

fn logical_geometry(
    geometry: WindowGeometry,
    scale_factor: f64,
) -> (f64, f64, f64, f64) {
    let scale_factor = if scale_factor.is_finite() && scale_factor > 0.0 {
        scale_factor
    } else {
        1.0
    };
    (
        geometry.width as f64 / scale_factor,
        geometry.height as f64 / scale_factor,
        geometry.x as f64 / scale_factor,
        geometry.y as f64 / scale_factor,
    )
}

pub fn window_geometry(window: &WebviewWindow) -> Result<WindowGeometry, String> {
    let position = window.outer_position().map_err(|error| error.to_string())?;
    let size = window.inner_size().map_err(|error| error.to_string())?;
    Ok(WindowGeometry {
        x: position.x,
        y: position.y,
        width: size.width,
        height: size.height,
    })
}

fn work_areas(window: &WebviewWindow) -> Result<Vec<WorkArea>, String> {
    Ok(window
        .available_monitors()
        .map_err(|error| error.to_string())?
        .into_iter()
        .map(|monitor| {
            let area = monitor.work_area();
            WorkArea {
                x: area.position.x,
                y: area.position.y,
                width: area.size.width,
                height: area.size.height,
            }
        })
        .collect())
}

fn geometry_is_visible(geometry: WindowGeometry, area: WorkArea) -> bool {
    let right = geometry.x.saturating_add(physical_width(geometry.width));
    let bottom = geometry.y.saturating_add(physical_width(geometry.height));
    let area_right = area.x.saturating_add(physical_width(area.width));
    let area_bottom = area.y.saturating_add(physical_width(area.height));
    geometry.x < area_right && right > area.x && geometry.y < area_bottom && bottom > area.y
}

fn clamp_geometry_to_area(
    mut geometry: WindowGeometry,
    area: WorkArea,
) -> WindowGeometry {
    geometry.width = geometry.width.min(area.width.max(1));
    geometry.height = geometry.height.min(area.height.max(1));
    let max_x = area
        .x
        .saturating_add(physical_width(area.width.saturating_sub(geometry.width)));
    let max_y = area
        .y
        .saturating_add(physical_width(area.height.saturating_sub(geometry.height)));
    geometry.x = geometry.x.clamp(area.x, max_x);
    geometry.y = geometry.y.clamp(area.y, max_y);
    geometry
}

fn adjacent_geometry(
    source: WindowGeometry,
    source_outer_width: u32,
    area: WorkArea,
) -> WindowGeometry {
    let source_outer_width = source_outer_width.max(source.width);
    let source_right = source.x.saturating_add(physical_width(source_outer_width));
    let area_right = area.x.saturating_add(physical_width(area.width));
    let right_space = area_right.saturating_sub(source_right).max(0) as u32;
    let left_space = source.x.saturating_sub(area.x).max(0) as u32;

    if let Some(geometry) =
        adjacent_geometry_in_space(source, source_outer_width, right_space, source_right, area)
    {
        return geometry;
    }
    if let Some(geometry) =
        adjacent_geometry_in_space(source, source_outer_width, left_space, source.x, area)
    {
        return geometry;
    }

    let x = if source_right.saturating_add(physical_width(source.width)) <= area_right {
        source_right
    } else {
        source.x.saturating_sub(physical_width(source.width))
    };
    clamp_geometry_to_area(
        WindowGeometry {
            x,
            y: source.y,
            width: source.width,
            height: source.height,
        },
        area,
    )
}

fn adjacent_geometry_in_space(
    source: WindowGeometry,
    source_outer_width: u32,
    available_outer_width: u32,
    edge: i32,
    area: WorkArea,
) -> Option<WindowGeometry> {
    if available_outer_width < MIN_ADJACENT_WINDOW_OUTER_WIDTH {
        return None;
    }
    let outer_width = source_outer_width.min(available_outer_width);
    let frame_width = source_outer_width.saturating_sub(source.width);
    let width = outer_width.saturating_sub(frame_width).max(1);
    let x = if edge == source.x {
        source.x.saturating_sub(physical_width(outer_width))
    } else {
        edge
    };
    Some(clamp_geometry_to_area(
        WindowGeometry {
            x,
            y: source.y,
            width,
            height: source.height,
        },
        area,
    ))
}

fn saved_window_geometry(app_handle: &AppHandle) -> Result<Option<WindowGeometry>, String> {
    let settings =
        load_settings_file(&settings_path(app_handle)?).map_err(|error| error.to_string())?;
    match settings.get("windowGeometry") {
        Some(value) => serde_json::from_value(value.clone())
            .map(Some)
            .map_err(|error| format!("Saved window geometry is invalid: {error}")),
        None => Ok(None),
    }
}

pub fn restore_saved_window_geometry(
    app_handle: &AppHandle,
    window: &WebviewWindow,
) -> Result<(), String> {
    let Some(saved) = saved_window_geometry(app_handle)? else {
        return Ok(());
    };
    if saved.width == 0 || saved.height == 0 {
        return Ok(());
    }
    let areas = work_areas(window)?;
    let geometry = if areas.iter().any(|area| geometry_is_visible(saved, *area)) {
        saved
    } else {
        let fallback = areas
            .first()
            .copied()
            .ok_or_else(|| "No display is available.".to_string())?;
        clamp_geometry_to_area(saved, fallback)
    };
    window
        .set_size(PhysicalSize::new(geometry.width, geometry.height))
        .map_err(|error| error.to_string())?;
    window
        .set_position(PhysicalPosition::new(geometry.x, geometry.y))
        .map_err(|error| error.to_string())
}

/// Persists a previously observed geometry without querying a window from its
/// close callback. Calling native window getters while Windows is dispatching
/// `CloseRequested` can re-enter the UI thread and prevent the close request
/// from completing.
pub fn save_window_geometry(
    app_handle: &AppHandle,
    geometry: WindowGeometry,
) -> Result<(), String> {
    let mut updates = Map::new();
    updates.insert(
        "windowGeometry".into(),
        serde_json::to_value(geometry).map_err(|error| error.to_string())?,
    );
    merge_settings(&settings_path(app_handle)?, updates).map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn load_settings(app_handle: AppHandle) -> Result<Value, String> {
    Ok(
        load_application_settings(&settings_path(&app_handle)?, &fold_state_path(&app_handle)?)
            .map_err(|error| error.to_string())?
            .settings,
    )
}

#[tauri::command]
pub fn load_settings_status(app_handle: AppHandle) -> Result<SettingsLoadResult, String> {
    load_application_settings(&settings_path(&app_handle)?, &fold_state_path(&app_handle)?)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn save_settings(app_handle: AppHandle, updates: Value) -> Result<Value, String> {
    let updates: Map<String, Value> = updates
        .as_object()
        .cloned()
        .ok_or_else(|| "Settings update must be an object.".to_string())?;
    merge_settings(&settings_path(&app_handle)?, updates).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn load_markdown_style(
    app_handle: AppHandle,
    default_css: String,
) -> Result<MarkdownStyleFile, String> {
    load_markdown_style_file(&markdown_style_path(&app_handle)?, &default_css)
}

#[tauri::command]
pub fn save_markdown_style(
    app_handle: AppHandle,
    css: String,
) -> Result<MarkdownStyleFile, String> {
    save_markdown_style_file(&markdown_style_path(&app_handle)?, &css)
}

#[tauri::command]
pub fn open_markdown_style(app_handle: AppHandle) -> Result<(), String> {
    let path = markdown_style_path(&app_handle)?;
    if !path.exists() {
        return Err("Markdown CSSファイルがまだ生成されていません。".into());
    }
    app_handle
        .opener()
        .open_path(path.to_string_lossy().into_owned(), None::<&str>)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn update_external_app_settings(
    app_handle: AppHandle,
    upserts: Vec<Value>,
    removed_ids: Vec<String>,
    presentation_line_threshold: u64,
    image_a4_target_width: u64,
    image_equal_padding: u64,
) -> Result<Value, String> {
    merge_external_app_settings(
        &settings_path(&app_handle)?,
        upserts,
        removed_ids,
        presentation_line_threshold,
        image_a4_target_width,
        image_equal_padding,
    )
    .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn save_fold_state(
    app_handle: AppHandle,
    document_path: String,
    state: Value,
) -> Result<Value, String> {
    merge_fold_state(&fold_state_path(&app_handle)?, document_path, state)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn get_initial_files(
    window: WebviewWindow,
    state: State<'_, AppState>,
) -> Result<Vec<String>, String> {
    get_initial_launch(window, state).map(|launch| launch.paths)
}

#[tauri::command]
pub fn get_initial_launch(
    window: WebviewWindow,
    state: State<'_, AppState>,
) -> Result<crate::launch_options::WindowLaunch, String> {
    Ok(state
        .initial_files
        .lock()
        .map_err(|_| "Initial file state is unavailable.".to_string())?
        .remove(window.label())
        .unwrap_or_default())
}

#[tauri::command]
pub async fn open_in_new_window(
    app_handle: AppHandle,
    state: State<'_, AppState>,
    window: WebviewWindow,
    path: String,
    lite_mode: Option<bool>,
) -> Result<(), String> {
    let remote = is_spmd_uri(&path);
    if remote {
        parse_spmd_uri(&path).map_err(|error| error.to_string())?;
    } else if !is_supported_document(Path::new(&path)) {
        return Err(AppError::UnsupportedDocument(path).to_string());
    }
    if !remote && !Path::new(&path).exists() {
        return Err(AppError::FileNotFound(path).to_string());
    }
    let sequence = state.window_sequence.fetch_add(1, Ordering::Relaxed);
    let label = format!(
        "viewer-{}-{sequence}",
        chrono::Utc::now().timestamp_millis()
    );
    let source = window_geometry(&window)?;
    let source_outer_width = window
        .outer_size()
        .map_err(|error| error.to_string())?
        .width;
    let scale_factor = window.scale_factor().map_err(|error| error.to_string())?;
    let area = window
        .current_monitor()
        .map_err(|error| error.to_string())?
        .or_else(|| window.primary_monitor().ok().flatten())
        .map(|monitor| {
            let area = monitor.work_area();
            WorkArea {
                x: area.position.x,
                y: area.position.y,
                width: area.size.width,
                height: area.size.height,
            }
        })
        .ok_or_else(|| "No display is available.".to_string())?;
    let geometry = adjacent_geometry(source, source_outer_width, area);
    let (width, height, x, y) = logical_geometry(geometry, scale_factor);

    let mut builder = WebviewWindowBuilder::new(&app_handle, &label, WebviewUrl::App("index.html".into()));
    if let Some(directory) = &app_handle.state::<crate::launch_options::LaunchOptions>().settings_dir {
        builder = builder.data_directory(directory.join("WebView2"));
    }
    state.initial_files.lock()
        .map_err(|_| "Initial file state is unavailable.".to_string())?
        .insert(label.clone(), crate::launch_options::WindowLaunch::new(vec![path], lite_mode.unwrap_or(false)));
    let created_window =
        match builder
            .title(crate::launch_options::WindowTitle::create(None))
            .inner_size(width, height)
            .position(x, y)
            .prevent_overflow()
            .build()
        {
            Ok(created_window) => created_window,
            Err(error) => {
                if let Ok(mut initial_files) = state.initial_files.lock() {
                    initial_files.remove(&label);
                }
                return Err(error.to_string());
            }
        };
    created_window.show().map_err(|error| error.to_string())?;
    created_window
        .unminimize()
        .map_err(|error| error.to_string())?;
    created_window
        .set_focus()
        .map_err(|error| error.to_string())?;
    state
        .window_geometries
        .lock()
        .map_err(|_| "Window geometry state is unavailable.".to_string())?
        .insert(label, geometry);
    Ok(())
}

#[cfg(test)]
mod markdown_style_tests {
    use super::{load_markdown_style_file, save_markdown_style_file};

    #[test]
    fn creates_reads_and_atomically_replaces_the_fixed_css_file() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("markdown-style.css");
        let created = load_markdown_style_file(&path, ":scope { color: red; }").unwrap();
        assert_eq!(created.css, ":scope { color: red; }");
        assert_eq!(created.path, path.to_string_lossy());
        let saved = save_markdown_style_file(&path, ":scope { color: blue; }").unwrap();
        assert_ne!(created.revision, saved.revision);
        assert_eq!(load_markdown_style_file(&path, "ignored").unwrap(), saved);
        assert!(!directory.path().join("markdown-style.lock").exists());
    }
}

#[cfg(test)]
mod command_tests {
    use super::*;

    #[test]
    fn adjacent_window_prefers_the_right_of_its_source() {
        let area = WorkArea {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        };
        let source = WindowGeometry {
            x: 100,
            y: 120,
            width: 800,
            height: 600,
        };

        assert_eq!(
            adjacent_geometry(source, 820, area),
            WindowGeometry {
                x: 920,
                y: 120,
                width: 800,
                height: 600
            },
        );
    }

    #[test]
    fn adjacent_window_uses_the_left_when_right_would_overflow() {
        let area = WorkArea {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        };
        let source = WindowGeometry {
            x: 1100,
            y: 120,
            width: 800,
            height: 600,
        };

        assert_eq!(
            adjacent_geometry(source, 820, area),
            WindowGeometry {
                x: 280,
                y: 120,
                width: 800,
                height: 600
            },
        );
    }

    #[test]
    fn adjacent_window_shrinks_to_right_space_without_a_gap() {
        let area = WorkArea {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        };
        let source = WindowGeometry {
            x: 700,
            y: 120,
            width: 800,
            height: 600,
        };

        assert_eq!(
            adjacent_geometry(source, 820, area),
            WindowGeometry {
                x: 1520,
                y: 120,
                // The 20px non-client frame is preserved inside the 400px
                // physical free space.
                width: 380,
                height: 600,
            },
        );
    }

    #[test]
    fn adjacent_window_uses_exactly_the_200px_minimum_space() {
        let area = WorkArea {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        };
        let source = WindowGeometry {
            x: 900,
            y: 120,
            width: 800,
            height: 600,
        };

        assert_eq!(
            adjacent_geometry(source, 820, area),
            WindowGeometry {
                x: 1720,
                y: 120,
                width: 180,
                height: 600,
            },
        );
    }

    #[test]
    fn adjacent_window_shrinks_to_left_space_when_right_is_too_narrow() {
        let area = WorkArea {
            x: 0,
            y: 0,
            width: 1000,
            height: 800,
        };
        let source = WindowGeometry {
            x: 300,
            y: 80,
            width: 580,
            height: 600,
        };

        assert_eq!(
            adjacent_geometry(source, 600, area),
            WindowGeometry {
                x: 0,
                y: 80,
                width: 280,
                height: 600,
            },
        );
    }

    #[test]
    fn adjacent_window_uses_the_existing_cascade_when_both_sides_are_under_minimum() {
        let area = WorkArea {
            x: 0,
            y: 0,
            width: 400,
            height: 800,
        };
        let source = WindowGeometry {
            x: 180,
            y: 80,
            width: 220,
            height: 600,
        };

        assert_eq!(
            adjacent_geometry(source, 240, area),
            WindowGeometry {
                x: 0,
                y: 80,
                width: 220,
                height: 600,
            },
        );
    }

    #[test]
    fn adjacent_window_supports_negative_coordinate_work_areas_in_physical_pixels() {
        let area = WorkArea {
            x: -1920,
            y: -100,
            width: 1920,
            height: 1080,
        };
        let source = WindowGeometry {
            x: -1500,
            y: 40,
            width: 800,
            height: 600,
        };

        assert_eq!(
            adjacent_geometry(source, 820, area),
            WindowGeometry {
                x: -680,
                y: 40,
                width: 660,
                height: 600,
            },
        );
    }

    #[test]
    fn converts_physical_geometry_to_logical_coordinates_for_high_dpi_displays() {
        assert_eq!(
            logical_geometry(
                WindowGeometry {
                    x: -150,
                    y: 75,
                    width: 1000,
                    height: 750,
                },
                1.25,
            ),
            (800.0, 600.0, -120.0, 60.0),
        );
    }

    #[test]
    fn saved_geometry_outside_all_displays_is_clamped_to_a_work_area() {
        let area = WorkArea {
            x: 0,
            y: 0,
            width: 1200,
            height: 800,
        };
        let restored = clamp_geometry_to_area(
            WindowGeometry {
                x: 5000,
                y: -200,
                width: 1600,
                height: 900,
            },
            area,
        );

        assert_eq!(
            restored,
            WindowGeometry {
                x: 0,
                y: 0,
                width: 1200,
                height: 800
            }
        );
    }

}
