/*
 * Copyright (C) 2023 The Android Open Source Project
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

import {assertDefined} from '@common/assert';
import {makeRealTimestamp, timestampEqualityTester,} from '@common/time/testing/test_helpers';
import {getPerfettoTraceDescriptors} from '@compat/protobuf';
import {getPerfettoParser} from '@parsers/testing/fixture_utils';
import {Registry} from '@trace/proto_utils/tampered_message_type';
import {TransactionColumnType} from '@trace/transactions/transaction_column_type';
import {TransactionType} from '@trace/transactions/transaction_type';
import {CoarseVersion} from '@trace_api/coarse_version';
import {CustomQueryType} from '@trace_api/custom_query';
import {Parser} from '@trace_api/parser';
import {TraceType} from '@trace_api/trace_type';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {PropertyTreeNode, PropertyValue} from '@tree_node/property_tree_node';

describe('PerfettoParserTransactions', () => {
  let parser: Parser<HierarchyTreeNode>;

  beforeAll(async () => {
    const {name, descriptors} = await getPerfettoTraceDescriptors();
    Registry.getInstance().parseDescriptors(name, descriptors);
    jasmine.addCustomEqualityTester(timestampEqualityTester);
    parser = (await getPerfettoParser(
                  TraceType.TRANSACTIONS,
                  'traces/perfetto/transactions_trace.perfetto-trace',
                  ))
                 .parser;
  }, 30000);

  it('has expected trace type', () => {
    expect(parser.getTraceType()).toEqual(TraceType.TRANSACTIONS);
  });

  it('has expected coarse version', () => {
    expect(parser.getCoarseVersion()).toEqual(CoarseVersion.LATEST);
  });

  it('provides timestamps', () => {
    const timestamps = parser.getTimestamps();

    expect(timestamps.length).toBe(712);

    const expected = [
      makeRealTimestamp(1659507541051480997n),
      makeRealTimestamp(1659507541118452067n),
      makeRealTimestamp(1659507542621651001n),
    ];
    expect(timestamps.slice(0, 3)).toEqual(expected);
  });

  it('retrieves all entries', async () => {
    const entries = await parser.getAllEntries();
    expect(entries.length).toBe(712);
    expect(entries.every((entry) => entry !== undefined)).toBeTrue();
  });

  it('retrieves trace entry', async () => {
    const entry = await parser.getEntry(1);
    expect(entry.id).toBe('TransactionsTraceEntry entry');
  });

  describe('eager property fetching', () => {
    it('fetches id properties', async () => {
      const entry0 = await parser.getEntry(0);
      checkIdProperties(
          assertDefined(entry0.getChildByName('LayerCreationArgs')),
          undefined,
          1n,
          undefined,
          TransactionType.LAYER_ADDED,
      );
      checkIdProperties(
          assertDefined(entry0.getChildByName('LayerState')),
          2211908157441n,
          1n,
          undefined,
          TransactionType.LAYER_CHANGED,
      );

      const entry222 = await parser.getEntry(222);
      checkIdProperties(
          assertDefined(entry222.getChildByName('DisplayState')),
          6841882902621n,
          undefined,
          4294967295n,
          TransactionType.DISPLAY_CHANGED,
      );

      const entry351 = await parser.getEntry(351);
      checkIdProperties(
          assertDefined(
              entry351.getChildByName(TransactionType.LAYER_DESTROYED)),
          undefined,
          62n,
          undefined,
          TransactionType.LAYER_DESTROYED,
      );
      checkIdProperties(
          assertDefined(
              entry351.getChildByName(TransactionType.LAYER_HANDLE_DESTROYED),
              ),
          undefined,
          62n,
          undefined,
          TransactionType.LAYER_HANDLE_DESTROYED,
      );
      checkIdProperties(
          assertDefined(entry351.getChildByName(TransactionType.NO_OP)),
          6841882902741n,
          undefined,
          undefined,
          TransactionType.NO_OP,
      );
    });

    it('fetches and translates flags', async () => {
      const entry0 = await parser.getEntry(0);
      const n0 = assertDefined(entry0.getChildByName('LayerState'));
      checkEagerProperty<bigint>(n0, 'flagsId', 0n, 'eLayerChanged');

      const n1 = entry0.getAllChildren()[1];
      checkEagerProperty<bigint>(
          n1,
          'flagsId',
          1n,
          'eFlagsChanged | eDestinationFrameChanged',
      );

      const entry222 = await parser.getEntry(222);
      const n2 = assertDefined(entry222.getChildByName('DisplayState'));
      const expectedFlags =
          'eLayerStackChanged | eDisplayProjectionChanged | eFlagsChanged';
      checkEagerProperty<bigint>(n2, 'flagsId', 9n, expectedFlags);
    });

    it('fetches process properties', async () => {
      const transactions0 = (await parser.getEntry(0)).getAllChildren();
      const transactions1 = (await parser.getEntry(679)).getAllChildren();

      // translated due to uid/pid dual match though multiple uid=1003 in trace
      checkProcessProperties(transactions0[0], 515n, 1003n, 'process515');

      // not translated due to multiple uid=1003 processes in trace
      checkProcessProperties(transactions0[1], 0n, 1003n, undefined);

      // not translated due to missing process in trace
      checkProcessProperties(transactions1[0], 0n, 10239n, undefined);

      // translated due to uid/pid dual match
      checkProcessProperties(transactions1[3], 1593n, 1000n, 'process1593');

      // not translated due to zero uid/pid
      checkProcessProperties(transactions1[7], 0n, 0n, undefined);

      // translated due to single pid match
      checkProcessProperties(transactions1[8], 0n, 10169n, 'process3300');

      // translated due to single uid match
      checkProcessProperties(transactions1[9], 3300n, 0n, 'process3300');

      // not translated due to missing pid and uid
      checkProcessProperties(
          transactions1[11],
          undefined,
          undefined,
          undefined,
      );
    });

    function checkIdProperties(
        t: HierarchyTreeNode,
        transactionId: bigint|undefined,
        layerId: bigint|undefined,
        displayId: bigint|undefined,
        transactionType: TransactionType,
    ) {
      checkEagerProperty<bigint>(t, 'transactionId', transactionId);
      checkEagerProperty<bigint>(t, 'layerId', layerId);
      checkEagerProperty<bigint>(t, 'displayId', displayId);
      checkEagerProperty<TransactionType>(
          t,
          'transactionType',
          transactionType,
      );
    }

    function checkProcessProperties(
        t: HierarchyTreeNode,
        pid: bigint|undefined,
        uid: bigint|undefined,
        name: string|undefined,
    ) {
      checkEagerProperty<bigint>(t, 'pid', pid);
      checkEagerProperty<bigint>(t, 'uid', uid);
      checkEagerProperty<string>(t, 'processName', name);
    }

    function checkEagerProperty<T extends PropertyValue>(
        t: HierarchyTreeNode,
        name: string,
        val: T|undefined,
        formattedValue?: string,
    ) {
      const node = t.getEagerPropertyByName(name);
      expect(node?.getValue<T>()).toEqual(val);
      if (formattedValue) {
        expect(node?.formattedValue()).toEqual(formattedValue);
      }
    }
  });

  describe('lazy property fetching transforms fake proto from TP args', () => {
    let entry0: HierarchyTreeNode;
    let layerChange1: PropertyTreeNode;

    beforeAll(async () => {
      entry0 = await parser.getEntry(0);
      layerChange1 = await entry0.getAllChildren()[1].getAllProperties();
    });

    it('has no display state', () => {
      expect(entry0.getChildByName('DisplayState')).toBeUndefined();
    });

    it('translates LayerCreationArgs flags', async () => {
      const addedLayer =
          assertDefined(entry0.getChildByName('LayerCreationArgs'));
      const props = await addedLayer.getAllProperties();
      expect(props.getChildByName('flags')?.getValue<number>()).toBe(1024);
      expect(props.getChildByName('flags')?.formattedValue())
          .toBe('eOpaque (0x400)');
    });

    it('has default alpha value', () => {
      expect(
          layerChange1?.getChildByName('alpha')?.getValue<number>(),
          )
          .toBe(0);
    });

    it('has expected flags value', () => {
      expect(layerChange1?.getChildByName('flags')?.getValue<number>())
          .toBe(256);
    });

    it('has expected flags translation', () => {
      expect(layerChange1?.getChildByName('flags')?.formattedValue())
          .toBe('eEnableBackpressure (0x100)');
    });

    it('decodes enum IDs', async () => {
      expect(
          layerChange1?.getChildByName('dropInputMode')?.formattedValue(),
          )
          .toBe('NONE');

      const entry2 = await parser.getEntry(2);
      const layerChange2 = await entry2.getAllChildren()[0].getAllProperties();
      expect(
          layerChange2?.getChildByName('bufferData')
              ?.getChildByName('pixelFormat')
              ?.formattedValue(),
          )
          .toBe('PIXEL_FORMAT_RGBA_1010102');
    });

    it('decodes "what" field', async () => {
      const layerChanges0 =
          await entry0.getChildByName('LayerState')?.getAllProperties();
      expect(layerChanges0?.getChildByName('what')?.formattedValue())
          .toEqual(
              'eLayerChanged',
          );
      expect(layerChange1?.getChildByName('what')?.formattedValue())
          .toEqual(
              'eFlagsChanged | eDestinationFrameChanged',
          );

      const entry222 = await parser.getEntry(222);
      const displayChanges =
          await entry222.getChildByName('DisplayState')?.getAllProperties();
      const what = displayChanges?.getChildByName('what')?.formattedValue();
      expect(what).toEqual(
          'eLayerStackChanged | eDisplayProjectionChanged | eFlagsChanged',
      );
    });
  });

  describe('custom queries', () => {
    const range = {start: 0, end: 3};

    it('supports VSYNCID custom query', async () => {
      const entries = await parser.customQuery(CustomQueryType.VSYNCID, range);
      expect(entries).toEqual([1n, 2n, 3n]);
    });

    it('supports LOG_TABLE_FILTER_VALUES custom query', async () => {
      await checkFilterQuery(TransactionColumnType.TRANSACTION_ID, 1295);
      await checkFilterQuery(TransactionColumnType.VSYNC_ID, 712);
      await checkFilterQuery(TransactionColumnType.PID, 8);
      await checkFilterQuery(TransactionColumnType.UID, 7);
      await checkFilterQuery(TransactionColumnType.PROCESS, 4);
      await checkFilterQuery(TransactionColumnType.TRANSACTION_TYPE, 6);
      await checkFilterQuery(TransactionColumnType.LAYER_OR_DISPLAY_ID, 116);
      await checkFilterQuery(TransactionColumnType.FLAGS, 29);
    });

    async function checkFilterQuery(col: TransactionColumnType, size: number) {
      const values = await parser.customQuery(
          CustomQueryType.LOG_TABLE_FILTER_VALUES,
          range,
          col,
      );
      expect(values.length).toEqual(size);
      expect(new Set(values).size).toEqual(values.length);
    }
  });
});
