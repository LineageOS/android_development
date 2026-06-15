/*
 * Copyright (C) 2026 The Android Open Source Project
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
import {TestBed} from '@angular/core/testing';
import {MatButtonModule} from '@angular/material/button';
import {BrowserAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {makeRealTimestamp} from '@common/time/testing/test_helpers';
import {TIMESTAMP_NODE_FORMATTER} from '@trace/formatters';
import {PropertyTreeBuilder} from '@tree_node/testing/property_tree_builder';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {TimestampClickDetail} from '@ui/shared/viewers/viewer_event_details';

import {TimestampDataViewComponent} from './timestamp_data_view_component';

describe('TimestampDataViewComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: TimestampDataViewComponent;
  let dom: DOMTestHelper<TimestampDataViewComponent>;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [
            MatButtonModule,
            BrowserAnimationsModule,
            TimestampDataViewComponent,
          ],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(TimestampDataViewComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('can emit timestamp', async () => {
    const spy = spyOn(component.timestampClick, 'emit');
    const ts = makeRealTimestamp(BigInt('1659126889102158832'));
    const node = UiPropertyTreeNode.from(
        new PropertyTreeBuilder()
            .setRootId('test node')
            .setName('timestamp')
            .setValue(ts)
            .setFormatter(TIMESTAMP_NODE_FORMATTER)
            .build(),
    );
    dom.setComponentInput('node', node);
    await dom.whenStable();

    await dom.get('.time-button').click();

    expect(spy).toHaveBeenCalledOnceWith(
        new TimestampClickDetail(undefined, ts),
    );
  });
});
