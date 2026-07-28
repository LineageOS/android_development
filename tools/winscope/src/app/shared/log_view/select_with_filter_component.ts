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
import {CdkAccordionModule} from '@angular/cdk/accordion';
import {ListRange} from '@angular/cdk/collections';
import {
  CdkVirtualScrollViewport,
  ScrollingModule,
} from '@angular/cdk/scrolling';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  Signal,
  viewChild,
} from '@angular/core';
import {MatButtonModule} from '@angular/material/button';
import {MatCheckboxModule} from '@angular/material/checkbox';
import {
  MatOption,
  MatOptionModule,
  MatPseudoCheckboxModule,
} from '@angular/material/core';
import {MatDividerModule} from '@angular/material/divider';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {
  MatSelect,
  MatSelectChange,
  MatSelectModule,
} from '@angular/material/select';
import {MatTooltipModule} from '@angular/material/tooltip';
import {AbstractSelectComponent} from '@app/shared/user_input/abstract_select_component';
import {Timer} from '@common/time/timer';
import {equal} from '@common/typed_array';

const FILTER: string = 'filter';
const ALL_OPTIONS_SCROLL_VIEWPORT: string = 'allOptionsScrollViewport';

@Component({
  selector: 'select-with-filter',
  standalone: true,
  imports: [
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatDividerModule,
    MatTooltipModule,
    MatOptionModule,
    ScrollingModule,
    MatPseudoCheckboxModule,
    MatButtonModule,
    CdkAccordionModule,
    MatIconModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './select_with_filter_component.ng.html',
  styleUrls: ['select_with_filter_component.scss'],
})
export class SelectWithFilterComponent extends AbstractSelectComponent {
  private readonly changeDetectorRef = inject(ChangeDetectorRef);

  readonly options = input<readonly string[]>([]);
  readonly outerFilterWidth = input<string>('100px');
  readonly innerFilterWidth = input<string>('100');
  readonly flex = input<string>('none');
  readonly value = model<readonly string[]>();

  readonly selectChange = output<MatSelectChange>();

  readonly filterString = signal<string>('');
  private readonly renderedRange = signal<ListRange>({start: 0, end: 0});

  readonly select: Signal<MatSelect> = viewChild.required(MatSelect);
  readonly filterInput: Signal<ElementRef<HTMLInputElement> | undefined> =
    viewChild<ElementRef<HTMLInputElement>>(FILTER);
  readonly allOptionsViewport: Signal<CdkVirtualScrollViewport | undefined> =
    viewChild<CdkVirtualScrollViewport>(ALL_OPTIONS_SCROLL_VIEWPORT);

  readonly disabled = computed(() => {
    return this.options().length <= 1;
  });

  readonly nonHiddenOptions = computed<string[]>(() => {
    return this.options().filter((value: string) => {
      return !this.hideOption(value, this.filterString());
    });
  });

  readonly hiddenOptions = computed<string[]>(() => {
    return this.options().filter((value) =>
      this.hideOption(value, this.filterString()),
    );
  });

  readonly scrollMaxHeight = computed<string>(() => {
    return `${this.nonHiddenOptions().length * 48 + 24}px`;
  });

  readonly scrollWidth = computed<string>(() => {
    let maxOptionLength = 0;
    this.options().forEach((opt) => {
      maxOptionLength = Math.max(opt.length, maxOptionLength);
    });
    const width =
      maxOptionLength * SelectWithFilterComponent.CHAR_WIDTH +
      SelectWithFilterComponent.CHECKBOX_WIDTH +
      SelectWithFilterComponent.OPTION_PADDING_WIDTH +
      SelectWithFilterComponent.SCROLLBAR_WIDTH;
    return `${width}px`;
  });

  readonly outerFormFieldStyle = computed(() => {
    return {
      flex: this.flex(),
      width: this.outerFilterWidth(),
    };
  });

  readonly innerFormFieldStyle = computed(() => {
    return {
      flex: 'none',
      paddingTop: '2px',
      paddingLeft: '10px',
      paddingRight: '20px',
      paddingBottom: '10px',
      width: this.innerFilterWidth() + 'px',
    };
  });

  nonHiddenOptionToIndex: number[] = [];

  private lastClickedIndex: number | undefined;
  private lastEmittedValue: string[] | undefined;

  private static readonly CHECKBOX_WIDTH = 34;
  private static readonly OPTION_PADDING_WIDTH = 32;
  private static readonly SCROLLBAR_WIDTH = 8;
  private static readonly CHAR_WIDTH = 8.5;

  constructor() {
    super();

    effect(() => {
      const viewport = this.allOptionsViewport();
      viewport?.renderedRangeStream.subscribe((newRange) => {
        this.renderedRange.set(newRange);
      });
    });

    effect(() => {
      this.updateNonHiddenOptionToIndex([...this.options()]);
    });

    effect(() => {
      const newValue = this.value();
      const lastValue = this.lastEmittedValue ?? [];
      if (newValue !== undefined && !this.areArraysEqual(lastValue, newValue)) {
        this.onSelectChange(new MatSelectChange(this.select(), newValue));
      }
      this.changeDetectorRef.detectChanges();
    });
  }

  onSelectChange(event: MatSelectChange) {
    const newValue = event.value as string[];
    const oldValue = this.value() ?? [];
    const renderedOptionValues = new Set(
      this.select()?.options?.map((opt) => opt.value) ?? [],
    );
    const missingValues = oldValue.filter((val) => !newValue.includes(val));
    const droppedValues = missingValues.filter(
      (val) => !renderedOptionValues.has(val),
    );

    const correctedValue = Array.from(new Set(newValue.concat(droppedValues)));
    if (this.select()) {
      this.select().value = correctedValue;
    }
    this.value.set(correctedValue);

    const hasChanged =
      !this.lastEmittedValue ||
      !this.areArraysEqual(this.lastEmittedValue, correctedValue);
    if (hasChanged) {
      this.lastEmittedValue = correctedValue;
      this.selectChange.emit(new MatSelectChange(event.source, correctedValue));
    }
  }

  onSelectOpened() {
    this.handleSelectOpened(this.select());
    this.onFilterStringChange();
    this.allOptionsViewport()?.checkViewportSize();
    this.changeDetectorRef.detectChanges();
    void new Timer(100, 50).sleepMs().then(() => {
      this.filterInput()?.nativeElement.focus();
    });
  }

  onSelectClosed() {
    this.filterString.set('');
    this.changeDetectorRef.detectChanges();
  }

  onOptClick(e: MouseEvent, i: number, option: MatOption) {
    const select = this.select();
    const selectValueChanged = this.handleOptionClick({
      event: e,
      i,
      select,
      option,
      lastClickedIndex: this.lastClickedIndex,
      options: [...this.options()],
      filterString: this.filterString(),
    });
    if (selectValueChanged) {
      this.value.set(select.value);
      this.onSelectChange(new MatSelectChange(select, select.value));
    }
    this.lastClickedIndex = i;
  }

  selectedOptions(): string[] {
    const select = this.select();
    return [...this.options()].filter((o) => (select.value || []).includes(o));
  }

  selectedScrollHeight() {
    const opt1 = this.selectedOptions().length * 48 + 'px';
    return `min(30vh, ${opt1})`;
  }

  onSelectedOptionClick(option: string) {
    const select = this.select();
    const newValue = select.value.filter((val: string) => val !== option);
    this.value.set(newValue);
    select.value = newValue;
    this.onSelectChange(new MatSelectChange(select, select.value));
  }

  onFilterStringChange() {
    this.updateNonHiddenOptionToIndex([...this.options()]);
  }

  onAllButtonClick() {
    this.onToggleAll();
  }

  private updateNonHiddenOptionToIndex(options: string[]) {
    const nonHiddenOptionToIndex: number[] = [];
    const filterString = this.filterString();
    options.forEach((value, i) => {
      if (!this.hideOption(value, filterString)) {
        nonHiddenOptionToIndex.push(i);
      }
    });
    this.nonHiddenOptionToIndex = nonHiddenOptionToIndex;
  }

  protected override onToggleAll() {
    const select = this.select();
    this.handleToggleAll(select, [...this.options()], this.filterString());
    this.value.set(select.value);
    this.onSelectChange(new MatSelectChange(select, select.value));
  }

  private areArraysEqual(a: readonly string[], b: readonly string[]): boolean {
    if (a.length !== b.length) {
      return false;
    }
    const bSet = new Set(b);
    return a.every((val) => bSet.has(val));
  }
}
