// Package main provides a standalone helper tool to parse Android.bp files
// using the Soong Blueprint AST parser (`github.com/google/blueprint/parser`)
// and emit discovered native C/C++ test target metadata directly to stdout as
// JSON for consumption by the Python ASan Audit Runner pipeline (`asan_audit_runner.py`).
//
// Note: This script is intentionally designed as a lightweight, single-file CLI bridge
// for external tooling integration and does not follow a multi-package standard Go project structure.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"github.com/google/blueprint/parser"
)

// TargetModule represents a discovered Android.bp module definition.
type TargetModule struct {
	Name string `json:"name"`
	Type string `json:"type"`
	Path string `json:"path"`
}

func main() {
	targetType := flag.String("type", "", "Directive type to search for (e.g., cc_test, cc_test_library)")
	targetDir := flag.String("dir", ".", "Directory to scan for Android.bp files")
	targetArch := flag.String("arch", "x86_64", "Target architecture to filter (e.g. x86_64, x86, arm64)")
	nativeOnly := flag.Bool("native-only", false, "Find all modules compiling or executing native C/C++ code")
	jsonOutput := flag.Bool("json", false, "Output discovered modules as JSON array")
	flag.Parse()

	if !*nativeOnly && *targetType == "" {
		fmt.Fprintln(os.Stderr, "Error: Must provide --type flag (e.g. --type cc_test) or --native-only flag")
		os.Exit(1)
	}

	modules, bpFileCount, err := discoverModules(*targetDir, *targetType, *targetArch, *nativeOnly)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error scanning directory %q: %v\n", *targetDir, err)
		os.Exit(1)
	}

	if *jsonOutput {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		if err := enc.Encode(modules); err != nil {
			fmt.Fprintf(os.Stderr, "Error encoding JSON: %v\n", err)
			os.Exit(1)
		}
		return
	}

	for _, m := range modules {
		fmt.Printf("- %s %s [%s]\n", m.Type, m.Name, m.Path)
	}
	fmt.Fprintf(os.Stderr, "Scanned %d Android.bp files. Found %d target directives.\n", bpFileCount, len(modules))
}

// TODO(b/540464275): Add support for vendor: true HAL modules in vendor builds.
// isVendorModule reports whether a Blueprint module sets vendor: true.
func isVendorModule(module *parser.Module) bool {
	for _, prop := range module.Properties {
		if prop.Name != "vendor" {
			continue
		}
		if boolVal, ok := prop.Value.(*parser.Bool); ok && boolVal.Value {
			return true
		}
	}
	return false
}

// TODO(b/540464275): Add fuzzing support later for AIDL test modules.
// isAidlTest reports whether a Blueprint module represents an AIDL test or AIDL interface.
func isAidlTest(module *parser.Module) bool {
	if module.Type == "aidl_interface" || module.Type == "aidl_test" {
		return true
	}
	name := module.Name()
	if strings.Contains(strings.ToLower(name), "aidl") && strings.Contains(strings.ToLower(name), "test") {
		return true
	}
	return false
}

// isModuleEnabledForArch checks if a module is enabled for the specified architecture.
func isModuleEnabledForArch(module *parser.Module, targetArch string) bool {
	topLevelEnabled := true
	for _, prop := range module.Properties {
		if prop.Name != "enabled" {
			continue
		}
		if boolVal, ok := prop.Value.(*parser.Bool); ok {
			topLevelEnabled = boolVal.Value
		}
	}

	archOverrideFound := false
	archEnabled := false

	for _, prop := range module.Properties {
		if prop.Name != "arch" {
			continue
		}
		archMap, ok := prop.Value.(*parser.Map)
		if !ok {
			continue
		}
		for _, archProp := range archMap.Properties {
			if archProp.Name != targetArch {
				continue
			}
			archMapInner, ok := archProp.Value.(*parser.Map)
			if !ok {
				continue
			}
			for _, innerProp := range archMapInner.Properties {
				if innerProp.Name != "enabled" {
					continue
				}
				boolVal, ok := innerProp.Value.(*parser.Bool)
				if !ok {
					continue
				}
				archOverrideFound = true
				archEnabled = boolVal.Value
			}
		}
	}

	if archOverrideFound {
		return archEnabled
	}
	return topLevelEnabled
}

// discoverModules walks targetDir, parses Android.bp files, and returns matching target modules.
func discoverModules(targetDir string, targetType string, targetArch string, nativeOnly bool) (modules []TargetModule, bpFileCount int, err error) {
	walkErr := filepath.WalkDir(targetDir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			if d.Name() == ".git" || d.Name() == "out" {
				return filepath.SkipDir
			}
			return nil
		}
		if d.Name() != "Android.bp" {
			return nil
		}

		bpFileCount++
		f, openErr := os.Open(path)
		if openErr != nil {
			return nil
		}
		defer f.Close()

		fileAST, parseErrs := parser.Parse(path, f)
		if len(parseErrs) > 0 {
			return nil
		}

		for _, def := range fileAST.Defs {
			module, ok := def.(*parser.Module)
			if !ok {
				continue
			}

			// Exclude HAL / vendor modules with `vendor: true`
			if isVendorModule(module) {
				continue
			}

			// Exclude disabled modules for target arch (e.g. enabled: false without x86_64 override)
			if !isModuleEnabledForArch(module, targetArch) {
				continue
			}

			// TODO(b/540464275): Add fuzzing support later for these AIDL tests.
			if isAidlTest(module) {
				continue
			}

			if nativeOnly {
				if module.Type == "cc_test" || module.Type == "cc_test_library" {
					modules = append(modules, TargetModule{
						Name: module.Name(),
						Type: module.Type,
						Path: path,
					})
				}
			} else if module.Type == targetType {
				modules = append(modules, TargetModule{
					Name: module.Name(),
					Type: module.Type,
					Path: path,
				})
			}
		}
		return nil
	})

	if walkErr != nil {
		return nil, 0, fmt.Errorf("walking directory %q: %w", targetDir, walkErr)
	}
	return modules, bpFileCount, nil
}
