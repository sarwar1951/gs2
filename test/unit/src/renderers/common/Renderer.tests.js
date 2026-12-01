import NodeFrame from '../../../../../src/nodes/core/NodeFrame.js';
import { MeshBasicNodeMaterial, NodeUpdateType, RenderTarget, BoxGeometry, Mesh, PerspectiveCamera, Scene } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { getSharedRenderer } from '../../nodes/tsl/gpu-test-utils.js';

export default QUnit.module( 'Renderers', () => {

	QUnit.module( 'Common', () => {

		QUnit.module( 'Renderer', () => {

			QUnit.test( 'NodeFrame.update accepts optional deltaTime and updates FRAME nodes at frame 0', ( assert ) => {

				const frame = new NodeFrame();

				let calls = 0;
				const node = {
					getUpdateType: () => NodeUpdateType.FRAME,
					updateReference: () => node,
					update: () => {

						calls ++;

					}
				};

				frame.updateNode( node );
				assert.strictEqual( calls, 1, 'FRAME node runs on frame 0 before first update()' );
				frame.updateNode( node );
				assert.strictEqual( calls, 1, 'FRAME node skips duplicate update on frame 0' );

				frame.update( 0.5 );
				assert.strictEqual( frame.frameId, 1, 'frameId increments' );
				assert.strictEqual( frame.deltaTime, 0.5, 'deltaTime uses explicit argument' );
				assert.strictEqual( frame.time, 0.5, 'time accumulates explicit deltaTime' );
				frame.updateNode( node );
				assert.strictEqual( calls, 2, 'FRAME node runs again after update()' );

				frame.update( 0.25 );
				assert.strictEqual( frame.frameId, 2, 'frameId increments again' );
				assert.strictEqual( frame.deltaTime, 0.25, 'deltaTime updates' );
				assert.strictEqual( frame.time, 0.75, 'time accumulates' );

			} );

			QUnit.test( 'autoAdvanceFrame and advanceFrame control frames deterministically', async ( assert ) => {

				const renderer = await getSharedRenderer( 'webgpu' );

				if ( renderer === null || renderer.backend.isWebGPUBackend !== true ) {

					assert.ok( true, 'SKIPPED: WebGPU is not available.' );
					return;

				}

				const scene = new Scene();
				const camera = new PerspectiveCamera();
				camera.position.z = 2;

				let updateCount = 0;
				const colorUniform = uniform( 0 );
				colorUniform.updateType = NodeUpdateType.FRAME;
				colorUniform.onFrameUpdate( () => {

					updateCount ++;
					return updateCount;

				} );

				const material = new MeshBasicNodeMaterial();
				material.colorNode = colorUniform;

				const mesh = new Mesh( new BoxGeometry(), material );
				scene.add( mesh );

				const target = new RenderTarget( 4, 4 );
				const events = [];
				const origResolve = renderer.backend.resolveTimestamps;
				const origFinish = renderer._inspector.finish;
				const origBegin = renderer._inspector.begin;

				try {

					renderer.autoAdvanceFrame = false;
					renderer.setRenderTarget( target );

					renderer.advanceFrame( 1 / 60 );
					renderer.autoAdvanceFrame = false;
					assert.strictEqual( renderer._inspector.isRunning, true, 'redundant autoAdvanceFrame = false keeps manual frame open' );
					renderer.render( scene, camera );
					const countAfterFirst = updateCount;

					renderer.render( scene, camera );
					assert.strictEqual( updateCount, countAfterFirst, 'same frame skips FRAME update' );

					const frameBeforeAwait = renderer.info.frame;
					const timeBeforeAwait = renderer._nodes.nodeFrame.time;

					await renderer.readRenderTargetPixelsAsync( target, 0, 0, 1, 1 );
					await new Promise( resolve => requestAnimationFrame( () => requestAnimationFrame( resolve ) ) );

					assert.strictEqual( renderer.info.frame, frameBeforeAwait, 'info.frame stays fixed across awaits and rAF' );
					assert.strictEqual( renderer._nodes.nodeFrame.time, timeBeforeAwait, 'nodeFrame.time stays fixed across awaits and rAF' );

					renderer.backend.resolveTimestamps = function () {

						events.push( 'resolveTimestamps' );
						return origResolve.call( this );

					};

					renderer._inspector.finish = function () {

						events.push( `finish:${ renderer.info.render.frameCalls }` );
						return origFinish.call( this );

					};

					renderer._inspector.begin = function () {

						events.push( `begin:${ renderer.info.render.frameCalls }` );
						return origBegin.call( this );

					};

					renderer.advanceFrame( 1 / 60 );

					assert.deepEqual(
						events,
						[ 'resolveTimestamps', 'finish:2', 'begin:0' ],
						'advanceFrame resolves timestamps and finishes inspector before resetting info'
					);
					assert.strictEqual( renderer.info.frame, frameBeforeAwait + 1, 'info.frame advances' );
					assert.strictEqual( renderer._nodes.nodeFrame.frameId, frameBeforeAwait + 1, 'nodeFrame.frameId matches info.frame' );
					assert.ok( Math.abs( renderer._nodes.nodeFrame.deltaTime - ( 1 / 60 ) ) < 1e-9, 'deltaTime set from argument' );
					assert.ok( Math.abs( renderer._nodes.nodeFrame.time - ( timeBeforeAwait + 1 / 60 ) ) < 1e-9, 'time advances by deltaTime' );

					renderer.render( scene, camera );
					assert.strictEqual( updateCount, countAfterFirst + 1, 'FRAME-updated node runs again after advanceFrame()' );

				} finally {

					renderer.backend.resolveTimestamps = origResolve;
					renderer._inspector.finish = origFinish;
					renderer._inspector.begin = origBegin;
					renderer.autoAdvanceFrame = true;
					renderer.setRenderTarget( null );
					target.dispose();
					mesh.geometry.dispose();
					material.dispose();

				}

			} );

		} );

	} );

} );
