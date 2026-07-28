/*
 * Copyright (C) 2024 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {CommonModule} from '@angular/common';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  Signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {FormControl, ReactiveFormsModule, Validators} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {MatProgressSpinnerModule} from '@angular/material/progress-spinner';
import {autocompletion} from '@codemirror/autocomplete';
import {MySQL, sql} from '@codemirror/lang-sql';
import {defaultHighlightStyle, syntaxHighlighting} from '@codemirror/language';
import {Compartment, EditorState} from '@codemirror/state';
import {oneDark} from '@codemirror/theme-one-dark';
import {EditorView, keymap} from '@codemirror/view';
import {assertDefined} from '@common/assert';
import {KeyboardEventKey} from '@common/dom';
import {SQL_SCHEMA} from '@compat/autocomplete';
import {Analytics} from '@logging/analytics';
import {map} from 'rxjs/operators';

const EDITOR_CONTAINER: string = 'editorContainer';

/**
 * Component for the active search.
 */
@Component({
  selector: 'active-search',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './active_search_component.ng.html',
  styleUrls: ['active_search_component.scss'],
})
export class ActiveSearchComponent {
  readonly saveQueryField = input.required<TemplateRef<unknown>>();
  readonly saveQueryNameControl = input.required<FormControl>();

  readonly canClear = input(false);
  readonly canAdd = input(false);
  readonly isSearchInitialized = input(false);
  readonly lastTraceFailed = input(false);
  readonly isDarkMode = input(false);
  readonly executedQuery = input<string>();
  readonly label = input<string>();
  readonly lastQueryExecutionTime = input<string>();
  readonly runningQuery = input(false);

  readonly clearQueryClick = output();
  readonly searchQueryClick = output<string>();
  readonly addQueryClick = output();

  searchQueryControl = new FormControl('', Validators.required);

  readonly searchQueryInvalid = toSignal(
    this.searchQueryControl.statusChanges.pipe(
      map((status) => status === 'INVALID'),
    ),
    {initialValue: this.searchQueryControl.invalid},
  );

  readonly searchQueryValue = toSignal(this.searchQueryControl.valueChanges, {
    initialValue: this.searchQueryControl.value,
  });

  readonly editorContainer: Signal<ElementRef<HTMLElement> | undefined> =
    viewChild<ElementRef<HTMLElement>>(EDITOR_CONTAINER);
  readonly elementRef: ElementRef<HTMLElement> = inject(ElementRef);
  private editorView?: EditorView;
  private themeCompartment = new Compartment();
  private readOnlyCompartment = new Compartment();

  constructor() {
    effect(() => {
      const container = this.editorContainer();
      if (container && !this.editorView) {
        const state = EditorState.create({
          doc: this.searchQueryControl.value || '',
          extensions: [
            sql({
              schema: SQL_SCHEMA,
              dialect: MySQL,
              upperCaseKeywords: true,
            }),
            this.themeCompartment.of(this.getThemeExtensions()),
            this.readOnlyCompartment.of(EditorView.editable.of(true)),
            EditorView.lineWrapping,
            autocompletion(),
            keymap.of([
              {
                key: 'Ctrl-Enter',
                run: () => {
                  if (!this.searchQueryDisabled()) {
                    this.onSearchQueryClick();
                  }
                  return true;
                },
              },
            ]),
            EditorView.updateListener.of((update) => {
              if (update.docChanged) {
                this.searchQueryControl.setValue(update.state.doc.toString());
              }
            }),
          ],
        });
        this.editorView = new EditorView({
          state,
          parent: container.nativeElement,
        });
      }
    });

    effect(() => {
      const value = this.searchQueryValue();
      if (this.editorView && value !== this.editorView.state.doc.toString()) {
        this.editorView.dispatch({
          changes: {
            from: 0,
            to: this.editorView.state.doc.length,
            insert: value || '',
          },
        });
      }
    });

    effect(() => {
      this.isDarkMode();
      if (this.editorView) {
        this.editorView.dispatch({
          effects: this.themeCompartment.reconfigure(this.getThemeExtensions()),
        });
      }
    });

    effect(() => {
      const isRunning = !!this.runningQuery();
      this.editorView?.dispatch({
        effects: this.readOnlyCompartment.reconfigure(
          EditorView.editable.of(!isRunning),
        ),
      });
    });
  }

  updateText(text: string) {
    this.searchQueryControl.setValue(text);
    if (this.editorView) {
      this.editorView.dispatch({
        changes: {from: 0, to: this.editorView.state.doc.length, insert: text},
      });
      this.editorView.focus();
    }
  }

  readonly searchQueryDisabled = computed(() => {
    return (
      this.searchQueryInvalid() ||
      this.runningQuery() ||
      !this.isSearchInitialized()
    );
  });

  onTextAreaKeydown(event: KeyboardEvent) {
    event.stopPropagation();
    if (
      event.key === KeyboardEventKey.ENTER &&
      event.ctrlKey &&
      !this.searchQueryDisabled()
    ) {
      event.preventDefault();
      this.onSearchQueryClick();
    }
  }

  onEditorClick() {
    this.editorView?.focus();
  }

  onSearchQueryClick() {
    Analytics.TraceSearch.logQueryRequested('new');
    this.searchQueryClick.emit(assertDefined(this.searchQueryControl.value));
  }

  private getThemeExtensions() {
    const baseTheme = EditorView.theme({
      '&': {height: '100%'},
      '.cm-scroller': {overflow: 'auto'},
    });
    if (this.isDarkMode()) {
      return [baseTheme, oneDark];
    } else {
      return [baseTheme, syntaxHighlighting(defaultHighlightStyle)];
    }
  }
}
